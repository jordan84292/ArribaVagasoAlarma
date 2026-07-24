import {NativeModules} from 'react-native';

const {LockTask: Native} = NativeModules;

export function start(): Promise<void> {
  return Native.start();
}

export function stop(): Promise<void> {
  return Native.stop();
}
