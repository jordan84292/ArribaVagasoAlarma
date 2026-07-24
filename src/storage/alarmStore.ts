import AsyncStorage from '@react-native-async-storage/async-storage';
import type {Alarm} from '../types/Alarm';

const STORAGE_KEY = 'arriba_vagaso_alarms';

export class ConflictError extends Error {
  constructor() {
    super('An enabled alarm already exists at this time on an overlapping day');
    this.name = 'ConflictError';
  }
}

export function hasConflict(alarms: Alarm[], candidate: Alarm): boolean {
  if (!candidate.enabled) {
    return false;
  }
  return alarms.some(
    existing =>
      existing.id !== candidate.id &&
      existing.enabled &&
      existing.time === candidate.time &&
      existing.days.some(day => candidate.days.includes(day)),
  );
}

export async function loadAlarms(): Promise<Alarm[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  return raw ? (JSON.parse(raw) as Alarm[]) : [];
}

async function persist(alarms: Alarm[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(alarms));
}

export async function saveAlarm(alarm: Alarm): Promise<void> {
  const alarms = await loadAlarms();
  if (hasConflict(alarms, alarm)) {
    throw new ConflictError();
  }
  const next = alarms.filter(a => a.id !== alarm.id);
  next.push(alarm);
  await persist(next);
}

export async function deleteAlarm(id: string): Promise<void> {
  const alarms = await loadAlarms();
  await persist(alarms.filter(a => a.id !== id));
}
