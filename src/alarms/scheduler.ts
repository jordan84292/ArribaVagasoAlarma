import * as AlarmScheduler from '../native/AlarmScheduler';
import type {Alarm, Weekday} from '../types/Alarm';

const WEEKDAY_INDEX: Record<Weekday, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

const ALL_DAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

// Tag used in place of a Weekday to schedule/cancel/identify a no-days-picked
// alarm, which fires once at the next occurrence of its time and then turns
// itself off — rather than the previous behavior of silently never being
// scheduled at all when `days` was empty.
export const ONCE_TAG = 'once';

// The alarm-firing path is pure native (AlarmManager + a BroadcastReceiver
// that starts MainActivity directly) rather than notifee's trigger
// notifications — manual device testing (Android 14, real hardware) hit a
// reproducible notifee bug ("Cannot find enqueued record") right as the
// full-screen notification tried to display, even though the underlying
// AlarmManager timer and permissions were all firing correctly. Going native
// removes that failure point entirely and matches how real alarm-clock apps
// (e.g. AOSP DeskClock) are built: AlarmManager -> BroadcastReceiver ->
// startActivity, no notification involved in triggering the ring.
export class ExactAlarmPermissionError extends Error {
  constructor() {
    super('SCHEDULE_EXACT_ALARM is not granted');
    this.name = 'ExactAlarmPermissionError';
  }
}

export async function ensureExactAlarmPermission(): Promise<void> {
  const granted = await AlarmScheduler.canScheduleExactAlarms();
  if (!granted) {
    await AlarmScheduler.openExactAlarmSettings();
  }
}

export function nextOccurrenceForDay(time: string, day: Weekday): Date {
  const [hour, minute] = time.split(':').map(Number);
  const now = new Date();
  for (let offset = 0; offset < 8; offset++) {
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + offset);
    candidate.setHours(hour, minute, 0, 0);
    if (candidate.getDay() === WEEKDAY_INDEX[day] && candidate.getTime() > now.getTime()) {
      return candidate;
    }
  }
  throw new Error('No matching day found for: ' + day);
}

// A one-time alarm's "day" doesn't matter for finding its next fire time —
// just the next occurrence of that clock time, today if it hasn't passed
// yet, otherwise tomorrow.
export function nextOccurrenceOnce(time: string): Date {
  const [hour, minute] = time.split(':').map(Number);
  const now = new Date();
  const candidate = new Date(now);
  candidate.setHours(hour, minute, 0, 0);
  if (candidate.getTime() <= now.getTime()) {
    candidate.setDate(candidate.getDate() + 1);
  }
  return candidate;
}

export async function scheduleAlarm(alarm: Alarm): Promise<void> {
  await cancelAlarm(alarm.id);
  if (!alarm.enabled) {
    return;
  }
  // Checked here (not just left to throw) because on Android 13+ this
  // permission defaults to OFF and can only be granted through a Settings
  // screen the user has to visit — surfacing it as a typed error lets the
  // caller show a clear message and open that screen, instead of the native
  // SecurityException crashing the save with no indication why the alarm
  // was never actually armed.
  const granted = await AlarmScheduler.canScheduleExactAlarms();
  if (!granted) {
    throw new ExactAlarmPermissionError();
  }
  if (alarm.days.length === 0) {
    const timestamp = nextOccurrenceOnce(alarm.time).getTime();
    await AlarmScheduler.schedule(alarm.id, ONCE_TAG, timestamp);
    return;
  }
  for (const day of alarm.days) {
    const timestamp = nextOccurrenceForDay(alarm.time, day).getTime();
    await AlarmScheduler.schedule(alarm.id, day, timestamp);
  }
}

// Called after a day's alarm fires, to keep that day's weekly cycle going.
export async function rescheduleNextWeek(
  alarmId: string,
  day: Weekday,
  time: string,
): Promise<void> {
  const timestamp = nextOccurrenceForDay(time, day).getTime();
  await AlarmScheduler.schedule(alarmId, day, timestamp);
}

export async function cancelAlarm(alarmId: string): Promise<void> {
  for (const day of [...ALL_DAYS, ONCE_TAG]) {
    await AlarmScheduler.cancel(alarmId, day);
  }
}

export async function rescheduleAll(alarms: Alarm[]): Promise<void> {
  for (const alarm of alarms) {
    await scheduleAlarm(alarm);
  }
}
