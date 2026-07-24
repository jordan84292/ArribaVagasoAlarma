/**
 * Sample React Native App
 * https://github.com/facebook/react-native
 *
 * @format
 */

import { NewAppScreen } from '@react-native/new-app-screen';
import { useEffect, useState } from 'react';
import { Button, PermissionsAndroid, Platform, StatusBar, StyleSheet, Text, useColorScheme, View } from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import * as StepCounter from './src/native/StepCounter';
import * as RingingState from './src/native/RingingState';
import { scheduleAlarm, ensureExactAlarmPermission, nextOccurrenceForDay } from './src/alarms/scheduler';

function App() {
  const isDarkMode = useColorScheme() === 'dark';

  return (
    <SafeAreaProvider>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      <AppContent />
    </SafeAreaProvider>
  );
}

function AppContent() {
  const safeAreaInsets = useSafeAreaInsets();
  const [steps, setSteps] = useState<number | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);

  // TEMPORARY debug UI for Task 4 (native step counter) manual verification.
  // Removed in Task 9 once RingingScreen exists.
  async function testStepCounter() {
    if (Platform.OS === 'android') {
      await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION,
      );
    }
    const isAvail = await StepCounter.isAvailable();
    setAvailable(isAvail);
    if (isAvail) {
      await StepCounter.start(setSteps);
    }
  }

  const [ringingState, setRingingState] = useState<string>('-');

  // TEMPORARY debug UI for Task 5 (native ringing-state module) manual
  // verification. Removed in Task 9 once App.tsx wires this in for real.
  async function testSetRingingState() {
    await RingingState.setState({
      alarmId: 'debug-alarm',
      stepGoal: 50,
      audioUri: 'file://debug.mp3',
      useMathFallback: false,
    });
    setRingingState(JSON.stringify(await RingingState.getState()));
  }
  async function testGetRingingState() {
    setRingingState(JSON.stringify(await RingingState.getState()));
  }
  async function testClearRingingState() {
    await RingingState.clearState();
    setRingingState(JSON.stringify(await RingingState.getState()));
  }

  // TEMPORARY debug UI for Task 6 (notifee scheduling) manual verification.
  // Removed in Task 9/10 once real alarm screens exist. Split into two steps
  // so granting the exact-alarm permission (which detours to Settings and
  // back) doesn't eat into the "2 minutes from now" the second button computes.
  async function testEnsureAlarmPermission() {
    await ensureExactAlarmPermission();
  }
  const [targetInfo, setTargetInfo] = useState<string>('-');
  const [target, setTarget] = useState<Date | null>(null);
  async function testScheduleAlarm() {
    // The real Alarm model only has minute precision ("HH:mm") since that's
    // all a daily alarm needs — so the fastest a same-minute test can safely
    // land in a *different, still-future* minute is ~65s out (avoids the
    // edge case where truncating to the current minute is already past).
    const now = new Date(Date.now() + 65 * 1000);
    const day = (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][now.getDay()]) as any;
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes(),
    ).padStart(2, '0')}`;
    const computed = nextOccurrenceForDay(time, day);
    setTarget(computed);
    setTargetInfo(`pedido time=${time} day=${day} -> calculado=${computed.toString()}`);
    await scheduleAlarm({
      id: 'debug-scheduled-alarm',
      time,
      days: [day],
      enabled: true,
      audioUri: '',
      stepGoal: 10,
    });
  }

  const [countdown, setCountdown] = useState<string>('-');
  useEffect(() => {
    if (!target) return;
    const interval = setInterval(() => {
      const diffMs = target.getTime() - Date.now();
      if (diffMs <= 0) {
        setCountdown('YA (deberia estar sonando)');
        return;
      }
      const totalSec = Math.floor(diffMs / 1000);
      setCountdown(`${Math.floor(totalSec / 60)}m ${totalSec % 60}s`);
    }, 1000);
    return () => clearInterval(interval);
  }, [target]);

  return (
    <View style={styles.container}>
      <View style={{ padding: 16 }}>
        <Button title="Probar contador de pasos" onPress={testStepCounter} />
        <Text>Disponible: {String(available)}</Text>
        <Text>Pasos: {steps ?? '-'}</Text>
        <Button title="Set ringing state" onPress={testSetRingingState} />
        <Button title="Get ringing state" onPress={testGetRingingState} />
        <Button title="Clear ringing state" onPress={testClearRingingState} />
        <Text>Ringing state: {ringingState}</Text>
        <Button title="1) Asegurar permiso de alarmas" onPress={testEnsureAlarmPermission} />
        <Button title="2) Programar alarma (~1 min)" onPress={testScheduleAlarm} />
        <Text>{targetInfo}</Text>
        <Text>Faltan: {countdown}</Text>
      </View>
      <NewAppScreen
        templateFileName="App.tsx"
        safeAreaInsets={safeAreaInsets}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

export default App;
