import {
  scheduleAlarm,
  rescheduleAll,
  ExactAlarmPermissionError,
  PartialScheduleError,
} from './scheduler';
import * as AlarmScheduler from '../native/AlarmScheduler';
import type {Alarm} from '../types/Alarm';

jest.mock('../native/AlarmScheduler');

const mockedAlarmScheduler = AlarmScheduler as jest.Mocked<typeof AlarmScheduler>;

const alarm: Alarm = {
  id: '1',
  time: '07:00',
  days: ['mon', 'tue', 'wed'],
  enabled: true,
  audioUri: 'file://a.mp3',
  stepGoal: 50,
};

beforeEach(() => {
  jest.clearAllMocks();
  mockedAlarmScheduler.canScheduleExactAlarms.mockResolvedValue(true);
  mockedAlarmScheduler.cancel.mockResolvedValue(undefined);
  mockedAlarmScheduler.schedule.mockResolvedValue(undefined);
});

describe('scheduleAlarm', () => {
  test('checks the exact-alarm permission before cancelling any previously-armed day', async () => {
    // Regression test: scheduleAlarm used to call cancelAlarm() first and
    // check the permission after — a denied permission at that moment wiped
    // every already-scheduled day for this alarm (including one
    // rescheduleNextWeek had just re-armed) and then threw, leaving nothing
    // scheduled at all with no way to recover it.
    mockedAlarmScheduler.canScheduleExactAlarms.mockResolvedValue(false);

    await expect(scheduleAlarm(alarm)).rejects.toBeInstanceOf(ExactAlarmPermissionError);

    expect(mockedAlarmScheduler.cancel).not.toHaveBeenCalled();
    expect(mockedAlarmScheduler.schedule).not.toHaveBeenCalled();
  });

  test('still arms every other day when one day fails to schedule natively', async () => {
    // Regression test: a single rejected day used to abort the whole
    // for-loop, silently leaving every day after it in alarm.days
    // unscheduled.
    mockedAlarmScheduler.schedule.mockImplementation((_id, day) => {
      if (day === 'tue') {
        return Promise.reject(new Error('native SecurityException on tue'));
      }
      return Promise.resolve(undefined);
    });

    const error = await scheduleAlarm(alarm).catch(e => e);

    expect(error).toBeInstanceOf(PartialScheduleError);
    expect((error as PartialScheduleError).failedDays).toEqual(['tue']);
    const scheduledDays = mockedAlarmScheduler.schedule.mock.calls.map(call => call[1]);
    expect(scheduledDays).toEqual(['mon', 'tue', 'wed']);
  });

  test('cancels (does not schedule) when the alarm is disabled', async () => {
    await scheduleAlarm({...alarm, enabled: false});

    expect(mockedAlarmScheduler.cancel).toHaveBeenCalled();
    expect(mockedAlarmScheduler.schedule).not.toHaveBeenCalled();
  });
});

describe('rescheduleAll', () => {
  test("one alarm's failure does not stop later alarms from being (re)scheduled", async () => {
    // Regression test: rescheduleAll's for-loop had no try/catch — one
    // alarm rejecting used to abort scheduling for every alarm after it.
    const failing: Alarm = {...alarm, id: 'failing'};
    const healthy: Alarm = {...alarm, id: 'healthy', days: ['thu']};

    mockedAlarmScheduler.canScheduleExactAlarms.mockImplementation(() => {
      // First alarm processed fails permission check; subsequent ones succeed.
      const callCount = mockedAlarmScheduler.canScheduleExactAlarms.mock.calls.length;
      return Promise.resolve(callCount > 1);
    });

    await rescheduleAll([failing, healthy]);

    const scheduledFor = mockedAlarmScheduler.schedule.mock.calls.map(call => call[0]);
    expect(scheduledFor).toContain('healthy');
    expect(scheduledFor).not.toContain('failing');
  });
});
