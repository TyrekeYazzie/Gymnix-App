import { Alert } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useProfile } from '@/context/ProfileContext';
import { removeWorkoutPhoto } from '@/utils/workoutPhotos';

interface LogToDelete {
  table: 'workouts' | 'cardio_logs' | 'calorie_logs' | 'water_logs' | 'weight_logs';
  id: string;
  title: string;
  message: string;
  photoPath?: string | null;
}

/** Returns a function that asks before deleting a log, then deletes it. For lists; the log sheets have their own. */
export function useDeleteLog() {
  const { refreshProfile } = useProfile();

  return (log: LogToDelete, onDeleted: () => void) => {
    Alert.alert(log.title, log.message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from(log.table).delete().eq('id', log.id);
          if (error) { Alert.alert('Error', error.message); return; }
          onDeleted();
          // The photo lives in Storage, outside the row, so it goes separately.
          if (log.photoPath) await removeWorkoutPhoto(log.photoPath);
          // The database took the log's XP back; show the new total.
          await refreshProfile();
        },
      },
    ]);
  };
}
