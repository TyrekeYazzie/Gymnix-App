import { Alert } from 'react-native';

const mockResize = jest.fn();
const mockSave = jest.fn();
const mockLibrary = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: () => ({ resize: mockResize, renderAsync: async () => ({ saveAsync: mockSave }) }) },
}));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: () => mockLibrary() }));
jest.mock('expo-file-system', () => ({ File: class {} }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

import { pickWorkoutPhoto } from '@/utils/workoutPhotos';

let alert: jest.SpyInstance;
const pickFromLibrary = (width: number, height: number) => {
  mockLibrary.mockResolvedValue({ canceled: false, assets: [{ uri: 'file://big.jpg', width, height }] });
  const picked = pickWorkoutPhoto();
  alert.mock.calls.at(-1)![2].find((b: any) => b.text === 'Choose from Library').onPress();
  return picked;
};

beforeEach(() => {
  jest.clearAllMocks();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockSave.mockResolvedValue({ uri: 'file://small.jpg' });
});

test('large photos are scaled so the long side is 1280', async () => {
  expect(await pickFromLibrary(3024, 4032)).toBe('file://small.jpg');
  expect(mockResize).toHaveBeenLastCalledWith({ height: 1280 });
  await pickFromLibrary(4032, 3024);
  expect(mockResize).toHaveBeenLastCalledWith({ width: 1280 });
  expect(mockSave).toHaveBeenCalledWith({ format: 'jpeg', compress: 0.7 });
});

test('small photos are never scaled up', async () => {
  expect(await pickFromLibrary(800, 600)).toBe('file://small.jpg');
  expect(mockResize).not.toHaveBeenCalled();
});

test("a photo that can't be processed is refused with a message", async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  mockSave.mockRejectedValue(new Error('bad image'));
  expect(await pickFromLibrary(3024, 4032)).toBeNull();
  expect(alert.mock.calls.at(-1)![0]).toBe('Could not add photo');
});
