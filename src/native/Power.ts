import {NativeModules} from 'react-native';

const {PowerUtil: Native} = NativeModules;

export function isIgnoringBatteryOptimizations(): Promise<boolean> {
  return Native.isIgnoringBatteryOptimizations();
}

export function requestIgnoreBatteryOptimizations(): Promise<void> {
  return Native.requestIgnoreBatteryOptimizations();
}
