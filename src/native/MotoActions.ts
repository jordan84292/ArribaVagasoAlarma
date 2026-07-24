import {NativeModules} from 'react-native';

const {MotoActions: Native} = NativeModules;

// Resolves true if the OEM gesture-settings screen was found and opened,
// false if this device doesn't have it (not a Moto, or a different model).
export function openChopChopSettings(): Promise<boolean> {
  return Native.openChopChopSettings();
}
