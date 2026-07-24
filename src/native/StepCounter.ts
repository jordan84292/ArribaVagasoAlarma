import {NativeModules, NativeEventEmitter} from 'react-native';

const {StepCounter: Native} = NativeModules;
const emitter = new NativeEventEmitter(Native);

export function isAvailable(): Promise<boolean> {
  return Native.isAvailable();
}

let subscription: {remove: () => void} | null = null;

export async function start(onStep: (steps: number) => void): Promise<void> {
  subscription?.remove();
  subscription = emitter.addListener('StepCounter:update', (e: {steps: number}) =>
    onStep(e.steps),
  );
  await Native.startCounting();
}

export function stop(): void {
  subscription?.remove();
  subscription = null;
  Native.stopCounting();
}
