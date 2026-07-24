import {NativeModules} from 'react-native';

const {AlarmScheduler: Native} = NativeModules;

export function canScheduleExactAlarms(): Promise<boolean> {
  return Native.canScheduleExactAlarms();
}

export function openExactAlarmSettings(): Promise<void> {
  return Native.openExactAlarmSettings();
}

export function schedule(alarmId: string, day: string, timestamp: number): Promise<void> {
  return Native.schedule(alarmId, day, timestamp);
}

export function cancel(alarmId: string, day: string): Promise<void> {
  return Native.cancel(alarmId, day);
}

export interface LaunchAlarm {
  alarmId: string;
  day: string;
}

export function getLaunchAlarm(): Promise<LaunchAlarm | null> {
  return Native.getLaunchAlarm();
}

export function clearLaunchAlarm(): Promise<void> {
  return Native.clearLaunchAlarm();
}

export interface LastFired {
  alarmId: string;
  day: string;
  timestamp: number;
}

export function getLastFired(): Promise<LastFired | null> {
  // Guarded (unlike this file's other wrappers) because it's the first
  // AlarmScheduler call made unconditionally on every AlarmListScreen
  // mount/focus, including in the Jest environment where NativeModules
  // doesn't register a real native module at all.
  if (!Native) return Promise.resolve(null);
  return Native.getLastFired();
}
