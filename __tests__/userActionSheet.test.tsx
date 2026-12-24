import React from 'react';
import { Alert, Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';

jest.mock('@expo/vector-icons/Ionicons', () => 'Ionicons');
jest.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ theme: jest.requireActual('@/constants/theme').LIGHT_THEME }) }));
const mockInsert = jest.fn();
jest.mock('@/lib/supabase', () => ({ supabase: { from: (table: string) => ({ insert: (row: any) => mockInsert(table, row) }) } }));

import UserActionSheet from '@/components/UserActionSheet';

const user = { user_id: 'u2', username: 'someone', full_name: null, avatar_path: 'u2/1.jpg' };

const press = (r: renderer.ReactTestRenderer, label: string) => {
  let node: any = r.root.findAll(n => n.type === Text && n.props.children === label)[0];
  while (typeof node.props.onPress !== 'function') node = node.parent;
  return act(async () => { await node.props.onPress(); });
};

let alert: jest.SpyInstance;
const onClose = jest.fn();
const onBlocked = jest.fn();
const open = () => {
  let r!: renderer.ReactTestRenderer;
  act(() => { r = renderer.create(<UserActionSheet user={user} onClose={onClose} onBlocked={onBlocked} />); });
  return r;
};
// Presses a button on the latest system alert.
const answer = (text: string) => act(async () => {
  await alert.mock.calls.at(-1)![2].find((b: any) => b.text === text).onPress();
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockInsert.mockResolvedValue({ error: null });
});

test('reporting sends the reason with the name and photo they saw, then offers to block', async () => {
  const r = open();
  await press(r, 'Report');
  await press(r, 'Offensive name');
  expect(mockInsert).toHaveBeenCalledWith('user_reports', {
    reported_id: 'u2', reason: 'offensive_name', reported_name: '@someone', reported_avatar_path: 'u2/1.jpg',
  });
  expect(onClose).toHaveBeenCalled();
  expect(alert.mock.calls.at(-1)![0]).toBe('Report sent');
  expect(onBlocked).not.toHaveBeenCalled();
  await answer('Block');
  await answer('Block');
  expect(mockInsert).toHaveBeenLastCalledWith('user_blocks', { blocked_id: 'u2' });
  expect(onBlocked).toHaveBeenCalledWith('u2');
});

test('nobody is blocked until it is confirmed', async () => {
  const r = open();
  await press(r, 'Block');
  expect(mockInsert).not.toHaveBeenCalled();
  await answer('Block');
  expect(mockInsert).toHaveBeenCalledWith('user_blocks', { blocked_id: 'u2' });
  expect(onBlocked).toHaveBeenCalledWith('u2');
});

test('a failed block or report says so and keeps the menu open', async () => {
  mockInsert.mockResolvedValue({ error: { message: 'offline' } });
  const r = open();
  await press(r, 'Block');
  await answer('Block');
  expect(alert.mock.calls.at(-1)![0]).toBe('Error');
  await press(r, 'Report');
  await press(r, 'Something else');
  expect(alert.mock.calls.at(-1)![0]).toBe('Error');
  expect(onBlocked).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});
