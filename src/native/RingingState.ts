import {NativeModules} from 'react-native';

const {RingingState: Native} = NativeModules;

export interface RingingStateData {
  alarmId: string;
  stepGoal: number;
  audioUri: string;
  useMathFallback: boolean;
}

export function setState(data: RingingStateData): Promise<void> {
  return Native.setState(data.alarmId, data.stepGoal, data.audioUri, data.useMathFallback);
}

export function clearState(): Promise<void> {
  return Native.clearState();
}

export function getState(): Promise<RingingStateData | null> {
  return Native.getState();
}
