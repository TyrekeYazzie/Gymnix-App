import React from 'react';
import { Alert, Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';

// The real one needs native animation code. This shows the row with its button.
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => ({
  __esModule: true,
  default: ({ children, renderRightActions }: any) => <>{children}{renderRightActions()}</>,
}));
jest.mock('@expo/vector-icons/Ionicons', () => 'Ionicons');
const mockRefresh = jest.fn(async () => {});
const mockEq = jest.fn();
const mockFrom = jest.fn((_table: string) => ({ delete: () => ({ eq: mockEq }) }));
const mockRemovePhoto = jest.fn(async (_path: string) => {});
const mockNavigate = jest.fn();
jest.mock('@/lib/supabase', () => ({ supabase: { from: (t: string) => mockFrom(t) } }));
jest.mock('@/context/ProfileContext', () => ({ useProfile: () => ({ refreshProfile: mockRefresh }) }));
jest.mock('@/utils/workoutPhotos', () => ({ removeWorkoutPhoto: (p: string) => mockRemovePhoto(p) }));
jest.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ theme: jest.requireActual('@/constants/theme').LIGHT_THEME }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ navigate: mockNavigate }), useSegments: () => ['(tabs)', 'workouts'] }));

import SwipeToDelete from '@/components/SwipeToDelete';
import PasswordInput from '@/components/PasswordInput';
import { useDeleteLog } from '@/hooks/useDeleteLog';
import { claimRowTouch, useSwipeTabs } from '@/hooks/useSwipeTabs';

const render = (el: React.ReactElement) => {
  let r!: renderer.ReactTestRenderer;
  act(() => { r = renderer.create(el); });
  return r;
};
const byLabel = (r: renderer.ReactTestRenderer, label: string) =>
  r.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function')[0];

beforeEach(() => jest.clearAllMocks());

test('the red button asks to delete that row', () => {
  const onDelete = jest.fn();
  const r = render(
    <SwipeToDelete background="#fff" label="Delete Bench" onDelete={onDelete}><Text>Bench</Text></SwipeToDelete>
  );
  act(() => byLabel(r, 'Delete Bench').props.onPress());
  expect(onDelete).toHaveBeenCalledTimes(1);
});

describe('useDeleteLog', () => {
  const ask = (onDeleted: () => void) => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    let confirmDelete!: ReturnType<typeof useDeleteLog>;
    const Probe = () => { confirmDelete = useDeleteLog(); return null; };
    render(<Probe />);
    confirmDelete({ table: 'workouts', id: 'w1', title: 'Delete Workout', message: 'Remove?', photoPath: 'u/w1.jpg' }, onDeleted);
    return { alert, buttons: alert.mock.calls[0][2]! };
  };

  test('nothing is deleted until Delete is confirmed', async () => {
    const onDeleted = jest.fn();
    const { buttons } = ask(onDeleted);
    expect(buttons.map(b => b.text)).toEqual(['Cancel', 'Delete']);
    expect(mockFrom).not.toHaveBeenCalled();
    mockEq.mockResolvedValue({ error: null });
    await buttons[1].onPress!();
    expect(mockFrom).toHaveBeenCalledWith('workouts');
    expect(mockEq).toHaveBeenCalledWith('id', 'w1');
    expect(mockRemovePhoto).toHaveBeenCalledWith('u/w1.jpg');
    expect(onDeleted).toHaveBeenCalledTimes(1);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  test('a failed delete keeps the row and its photo', async () => {
    const onDeleted = jest.fn();
    const { alert, buttons } = ask(onDeleted);
    mockEq.mockResolvedValue({ error: { message: 'offline' } });
    await buttons[1].onPress!();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(mockRemovePhoto).not.toHaveBeenCalled();
    expect(alert).toHaveBeenLastCalledWith('Error', 'offline');
  });
});

test('a left swipe on a row never changes tabs; other edge swipes still do', () => {
  let h!: ReturnType<typeof useSwipeTabs>;
  const Probe = () => { h = useSwipeTabs(); return null; };
  render(<Probe />);
  const swipe = (dx: number, onRow: boolean, timestamp: number) => {
    const startX = dx < 0 ? 745 : 5; // the jest screen is 750 wide
    const event = (x: number, t: number) => ({
      nativeEvent: { pageX: x, pageY: 100, timestamp: t, touches: [{}] },
      touchHistory: {
        numberActiveTouches: 1, indexOfSingleActiveTouch: 0, mostRecentTimeStamp: t,
        touchBank: [{ touchActive: true, startPageX: startX, startPageY: 100, startTimeStamp: timestamp, currentPageX: x, currentPageY: 100, currentTimeStamp: t, previousPageX: startX, previousPageY: 100, previousTimeStamp: timestamp }],
      },
    }) as any;
    const start = event(startX, timestamp);
    h.onStartShouldSetResponderCapture!(start);
    if (onRow) claimRowTouch(start);
    return h.onMoveShouldSetResponderCapture!(event(startX + dx, timestamp + 50));
  };
  expect(swipe(-60, true, 1000)).toBe(false);
  expect(swipe(-60, false, 2000)).toBe(true);
  expect(swipe(60, true, 3000)).toBe(true);
});

test('the eye button shows and hides the password without changing it', () => {
  const r = render(<PasswordInput placeholder="Password" value="Abc1!" style={{ marginBottom: 16, padding: 16 }} />);
  const field = () => r.root.findAll(n => n.props.placeholder === 'Password' && 'secureTextEntry' in n.props)[0].props;
  expect(field().secureTextEntry).toBe(true);
  act(() => byLabel(r, 'Show password').props.onPress());
  expect(field()).toMatchObject({ secureTextEntry: false, value: 'Abc1!', autoCorrect: false, autoCapitalize: 'none' });
  act(() => byLabel(r, 'Hide password').props.onPress());
  expect(field().secureTextEntry).toBe(true);
});
