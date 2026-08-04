import React from 'react';
import {render, waitFor} from '@testing-library/react-native';
import App from './App';
import * as RingingState from './src/native/RingingState';
import * as RingingServiceControl from './src/native/RingingService';
import * as AlarmScheduler from './src/native/AlarmScheduler';
import * as StepCounter from './src/native/StepCounter';
import {loadAlarms} from './src/storage/alarmStore';
import {rescheduleNextWeek} from './src/alarms/scheduler';

jest.mock('./src/native/RingingState');
// RingingService.ts and StepCounter.ts both call `new NativeEventEmitter()`
// at module scope, which throws immediately in the Jest environment (no
// real native module registered) — before a bare jest.mock() automock ever
// gets a chance to intervene, since automock still has to import the real
// module first to see its shape. Explicit factories skip that entirely.
jest.mock('./src/native/RingingService', () => ({
  start: jest.fn(),
  stop: jest.fn(),
  getCurrentSteps: jest.fn(),
  onStep: jest.fn(() => () => {}),
  onDismissed: jest.fn(() => () => {}),
}));
jest.mock('./src/native/AlarmScheduler');
jest.mock('./src/native/StepCounter', () => ({
  isAvailable: jest.fn(),
}));
jest.mock('./src/storage/alarmStore');
jest.mock('./src/alarms/scheduler');
// Never resolves, so `initialRoute` stays null and the NavigationContainer
// branch (AlarmListScreen, illustrations, etc.) never mounts — this test is
// only about App.tsx's own ringing-resume orchestration.
jest.mock('./src/storage/onboarding', () => ({
  isOnboardingComplete: () => new Promise(() => {}),
}));
// RingingScreen pulls in react-native-sound and StepCounter's event
// listener wiring, neither relevant here — stub it to a plain View so this
// test only exercises App.tsx's own logic.
jest.mock('./src/screens/RingingScreen', () => {
  const {View} = require('react-native');
  return () => <View testID="ringing-screen" />;
});
// App.tsx also imports AlarmFormScreen directly for the Stack.Navigator —
// even though this test never mounts it (initialRoute never resolves),
// just importing it pulls in these native-only modules, same as
// AlarmFormScreen.test.tsx has to guard against.
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  keepLocalCopy: jest.fn(),
  types: {audio: 'public.audio'},
}));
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

const mockedRingingState = RingingState as jest.Mocked<typeof RingingState>;
const mockedRingingServiceControl = RingingServiceControl as jest.Mocked<typeof RingingServiceControl>;
const mockedAlarmScheduler = AlarmScheduler as jest.Mocked<typeof AlarmScheduler>;
const mockedStepCounter = StepCounter as jest.Mocked<typeof StepCounter>;
const mockedLoadAlarms = loadAlarms as jest.Mock;
const mockedRescheduleNextWeek = rescheduleNextWeek as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockedStepCounter.isAvailable.mockResolvedValue(true);
  mockedRingingServiceControl.start.mockResolvedValue(undefined);
  mockedAlarmScheduler.getLaunchAlarm.mockResolvedValue(null);
  mockedAlarmScheduler.clearLaunchAlarm.mockResolvedValue(undefined);
  mockedRescheduleNextWeek.mockResolvedValue(undefined);
});

test('resuming a ring from persisted RingingState still reschedules next week — regression for the permanently-stuck-alarm bug', async () => {
  // Simulates the safety-net path: the app comes back (e.g. after a force-
  // stop mid-ring left RingingState.setState()'s data behind without ever
  // reaching RingingService.stopRinging()), and RingingState.getState()
  // finds that stale, non-null state.
  mockedRingingState.getState.mockResolvedValue({
    alarmId: 'alarm-1',
    day: 'tue',
    stepGoal: 20,
    audioUri: 'file://a.mp3',
    useMathFallback: false,
  });
  mockedLoadAlarms.mockResolvedValue([
    {
      id: 'alarm-1',
      time: '07:00',
      days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
      enabled: true,
      audioUri: 'file://a.mp3',
      stepGoal: 20,
    },
  ]);

  await render(<App />);

  await waitFor(() => {
    expect(mockedRescheduleNextWeek).toHaveBeenCalledWith('alarm-1', 'tue', '07:00');
  });
  // The safety net's original job (restarting the sound) must still happen.
  expect(mockedRingingServiceControl.start).toHaveBeenCalledWith(20, 'file://a.mp3');
  // This path never goes through beginRinging, so it must not touch the
  // native launch-alarm intent extras that belong to that other path.
  expect(mockedAlarmScheduler.getLaunchAlarm).not.toHaveBeenCalled();
});

test('does not reschedule a once-only alarm resumed from persisted state', async () => {
  mockedRingingState.getState.mockResolvedValue({
    alarmId: 'alarm-1',
    day: 'once',
    stepGoal: 20,
    audioUri: 'file://a.mp3',
    useMathFallback: false,
  });
  mockedLoadAlarms.mockResolvedValue([]);

  await render(<App />);

  await waitFor(() => {
    expect(mockedRingingServiceControl.start).toHaveBeenCalled();
  });
  expect(mockedRescheduleNextWeek).not.toHaveBeenCalled();
});
