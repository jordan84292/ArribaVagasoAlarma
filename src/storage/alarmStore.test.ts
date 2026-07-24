import {hasConflict} from './alarmStore';
import type {Alarm} from '../types/Alarm';

const base: Alarm = {
  id: '1',
  time: '07:00',
  days: ['mon', 'tue'],
  enabled: true,
  audioUri: 'file://a.mp3',
  stepGoal: 50,
};

test('flags a conflict when time and a day overlap with another enabled alarm', () => {
  const candidate: Alarm = {...base, id: '2', days: ['tue', 'wed']};
  expect(hasConflict([base], candidate)).toBe(true);
});

test('no conflict when the day does not overlap', () => {
  const candidate: Alarm = {...base, id: '2', days: ['wed']};
  expect(hasConflict([base], candidate)).toBe(false);
});

test('no conflict when the existing alarm is disabled', () => {
  const disabled: Alarm = {...base, enabled: false};
  const candidate: Alarm = {...base, id: '2'};
  expect(hasConflict([disabled], candidate)).toBe(false);
});

test('editing an alarm does not conflict with itself', () => {
  const candidate: Alarm = {...base};
  expect(hasConflict([base], candidate)).toBe(false);
});
