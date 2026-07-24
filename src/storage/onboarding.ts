import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'arriba_vagaso_onboarding_complete';

export async function isOnboardingComplete(): Promise<boolean> {
  return (await AsyncStorage.getItem(STORAGE_KEY)) === 'true';
}

export async function setOnboardingComplete(): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, 'true');
}
