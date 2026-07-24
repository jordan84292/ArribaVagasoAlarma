import React from 'react';
import {render, fireEvent} from '@testing-library/react-native';
import AlarmFormScreen from './AlarmFormScreen';
import * as store from '../storage/alarmStore';

jest.mock('../storage/alarmStore');
jest.mock('../alarms/scheduler');
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  keepLocalCopy: jest.fn(),
  types: {audio: 'public.audio'},
}));
// react-native-sound checks NativeModules eagerly at import time, which
// throws outside a real native runtime — never exercised before this
// screen also started importing it for sound preview.
jest.mock('react-native-sound', () => {
  class MockSound {
    static setCategory = jest.fn();
    static MAIN_BUNDLE = 'MAIN_BUNDLE';
    play = jest.fn();
    stop = jest.fn();
    release = jest.fn();
    constructor(_source: string, _basePath: string, callback?: (error: unknown) => void) {
      callback?.(null);
    }
  }
  return MockSound;
});

test('rejects saving a conflicting alarm with an on-screen message', async () => {
  (store.loadAlarms as jest.Mock).mockResolvedValue([]);
  (store.saveAlarm as jest.Mock).mockRejectedValue(new store.ConflictError());
  const navigation = {goBack: jest.fn(), navigate: jest.fn()};
  const {getByText, findByText} = await render(
    <AlarmFormScreen navigation={navigation} route={{params: {}}} />,
  );
  fireEvent.press(getByText('Guardar'));
  expect(
    await findByText('Ya existe una alarma activa a esa hora en un día que se superpone'),
  ).toBeTruthy();
}, 15000);
