import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import { supabase } from '@/lib/supabase';
import { listAllInFolder, removeInBatches } from '@/utils/storageFolders';

const BUCKET = 'workout-photos';

// Signed URLs are only needed for as long as a screen has them on-screen;
// this covers a full app session comfortably without re-signing on every render.
const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour

// Photos are shrunk on the phone before upload: a full-size camera photo is
// several MB, and 1280px on the long side still looks sharp full-screen.
// Re-encoding also drops EXIF (GPS, device info), like profile pictures.
// The bucket has its own, looser limit as a backstop (see
// supabase/migrations/20261224010000_workout_photo_limits.sql).
const MAX_SIDE = 1280;
const JPEG_QUALITY = 0.7;

type PickedImage = { uri: string; width: number; height: number };

async function shrinkPhoto({ uri, width, height }: PickedImage): Promise<string> {
  const ctx = ImageManipulator.manipulate(uri);
  // Only ever scale down. Giving one side keeps the proportions.
  if (Math.max(width, height) > MAX_SIDE) {
    ctx.resize(width >= height ? { width: MAX_SIDE } : { height: MAX_SIDE });
  }
  const rendered = await ctx.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
  return saved.uri;
}

async function launchCamera(): Promise<PickedImage | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    Alert.alert('Camera access needed', 'Enable camera access in Settings to take a workout photo.');
    return null;
  }
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    quality: 1, // compression happens once, in shrinkPhoto
  });
  return result.canceled ? null : (result.assets[0] ?? null);
}

// No media-library permission request: the system photo picker only returns
// the image the user taps, so none is needed for images (see Expo's
// ImagePicker docs) — requesting it just blocked users who'd denied access.
async function launchLibrary(): Promise<PickedImage | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    quality: 1, // compression happens once, in shrinkPhoto
  });
  return result.canceled ? null : (result.assets[0] ?? null);
}

// Shows the take-photo / choose-from-library / cancel prompt and returns the
// local file:// URI of the shrunk photo, or null if they backed out at any point.
export function pickWorkoutPhoto(): Promise<string | null> {
  return new Promise((resolve) => {
    const pickWith = async (launch: () => Promise<PickedImage | null>) => {
      try {
        const image = await launch();
        resolve(image ? await shrinkPhoto(image) : null);
      } catch (err) {
        console.error('Failed to prepare workout photo:', err);
        Alert.alert('Could not add photo', 'Please try again or choose a different photo.');
        resolve(null);
      }
    };
    Alert.alert(
      'Add a photo',
      'Capture today’s session',
      [
        { text: 'Take Photo', onPress: () => pickWith(launchCamera) },
        { text: 'Choose from Library', onPress: () => pickWith(launchLibrary) },
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) }
    );
  });
}

// Uploads a local photo for a specific workout and returns the storage path
// to save on that workout row (not a URL — the bucket is private, so display
// goes through getSignedPhotoUrls instead).
export async function uploadWorkoutPhoto(
  userId: string,
  workoutId: string,
  localUri: string
): Promise<string | null> {
  try {
    const bytes = await new File(localUri).bytes();
    const path = `${userId}/${workoutId}.jpg`;
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, bytes, { contentType: 'image/jpeg', upsert: true });
    if (error) {
      console.error('Failed to upload workout photo:', error.message);
      return null;
    }
    return path;
  } catch (err) {
    console.error('Failed to read workout photo file:', err);
    return null;
  }
}

// Deletes every workout photo this user has stored. Called right before
// account deletion — Storage objects aren't covered by the auth.users
// cascade that cleans up the rest of a deleted account's data (see
// supabase/migrations/20260812000000_delete_own_account.sql), so they'd
// otherwise be orphaned (unreachable, but still taking up storage).
// Best-effort: failures are logged, not thrown, so a storage hiccup never
// blocks the user from actually deleting their account.
export async function deleteAllWorkoutPhotos(userId: string): Promise<void> {
  const { names, error } = await listAllInFolder(BUCKET, userId);
  if (error) console.error('Failed to list workout photos for deletion:', error);
  // Remove whatever was listed even if a later page failed.
  await removeInBatches(BUCKET, names.map((name) => `${userId}/${name}`));
}

// Deletes one workout's photo when the workout itself is deleted, so the
// image doesn't outlive the log it belonged to. Best effort, like the above.
export async function removeWorkoutPhoto(path: string): Promise<void> {
  await removeInBatches(BUCKET, [path]);
}

// Batch-resolves storage paths to short-lived signed URLs for display.
export async function getSignedPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
  if (error || !data) {
    console.error('Failed to sign workout photo URLs:', error?.message);
    return {};
  }
  const map: Record<string, string> = {};
  for (const entry of data) {
    if (entry.path && entry.signedUrl && !entry.error) map[entry.path] = entry.signedUrl;
  }
  return map;
}
