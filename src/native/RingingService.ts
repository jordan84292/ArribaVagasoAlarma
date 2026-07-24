import {NativeEventEmitter, NativeModules} from 'react-native';

const {RingingServiceControl: Native} = NativeModules;
const emitter = new NativeEventEmitter(Native);

// Hands ringing off to the native foreground service (RingingService.kt),
// which owns the sound + step counting from here on — it keeps ringing even
// if this app gets closed, unlike anything driven from a React component.
export function start(stepGoal: number, audioUri: string): Promise<void> {
  return Native.start(stepGoal, audioUri);
}

// Used both for the normal "goal met" path and, critically, for the
// math-quiz fallback (no accelerometer for the service to judge completion
// by itself — JS is the only side that knows the quiz was answered).
export function stop(): Promise<void> {
  return Native.stop();
}

// The service may already have been counting for a while before a screen
// that displays progress (re)mounts — this lets that screen sync to the
// real count instead of restarting the display at 0.
export function getCurrentSteps(): Promise<number> {
  return Native.getCurrentSteps();
}

export function onStep(callback: (steps: number) => void): () => void {
  const subscription = emitter.addListener('StepCounter:update', (e: {steps: number}) =>
    callback(e.steps),
  );
  return () => subscription.remove();
}

// Fires when the service dismisses itself (step goal reached) — RingingScreen
// needs this to know to leave the ringing UI even when it wasn't the one
// that decided the goal was met.
export function onDismissed(callback: () => void): () => void {
  const subscription = emitter.addListener('RingingService:dismissed', callback);
  return () => subscription.remove();
}
