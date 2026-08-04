import {NativeModules} from 'react-native';

const {RingingState: Native} = NativeModules;

export interface RingingStateData {
  alarmId: string;
  // Which weekday (or the ONCE_TAG) this ring came from — needed so the
  // App.tsx safety-net path (resuming a ring from persisted state, rather
  // than from a fresh AlarmScheduler.getLaunchAlarm() intent) can still
  // call rescheduleNextWeek for the right day instead of silently skipping
  // it, which previously left the alarm permanently un-rearmed after any
  // ring that ended via an abnormal app teardown.
  day: string;
  stepGoal: number;
  audioUri: string;
  useMathFallback: boolean;
}

export function setState(data: RingingStateData): Promise<void> {
  return Native.setState(data.alarmId, data.day, data.stepGoal, data.audioUri, data.useMathFallback);
}

export function clearState(): Promise<void> {
  return Native.clearState();
}

export function getState(): Promise<RingingStateData | null> {
  return Native.getState();
}
