export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface Alarm {
  id: string;
  time: string; // "HH:mm", 24h
  days: Weekday[];
  enabled: boolean;
  audioUri: string;
  stepGoal: number;
}
