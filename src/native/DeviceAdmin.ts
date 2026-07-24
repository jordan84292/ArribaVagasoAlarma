import {NativeModules} from 'react-native';

const {DeviceAdmin: Native} = NativeModules;

export function isActive(): Promise<boolean> {
  return Native.isActive();
}

export function requestActivation(): Promise<void> {
  return Native.requestActivation();
}
