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

// The alarm-firing path is pure native (AlarmManager + a BroadcastReceiver
// that starts MainActivity directly) rather than notifee's trigger
// notifications — manual device testing (Android 14, real hardware) hit a
// reproducible notifee bug ("Cannot find enqueued record") right as the
// full-screen notification tried to display, even though the underlying
// AlarmManager timer and permissions were all firing correctly. Going native
// removes that failure point entirely and matches how real alarm-clock apps
// (e.g. AOSP DeskClock) are built: AlarmManager -> BroadcastReceiver ->
// startActivity, no notification involved in triggering the ring.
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

export async function scheduleAlarm(alarm: Alarm): Promise<void> {
  await cancelAlarm(alarm.id);
  if (!alarm.enabled) {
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
  for (const day of ALL_DAYS) {
    await AlarmScheduler.cancel(alarmId, day);
  }
}

export async function rescheduleAll(alarms: Alarm[]): Promise<void> {
  for (const alarm of alarms) {
    await scheduleAlarm(alarm);
  }
}
