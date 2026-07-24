/**
 * Arriba Vagaso
 * @format
 */

import { NewAppScreen } from '@react-native/new-app-screen';
import { useEffect, useRef, useState } from 'react';
import { AppState, Button, PermissionsAndroid, Platform, StatusBar, StyleSheet, Text, useColorScheme, View } from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as StepCounter from './src/native/StepCounter';
import * as RingingState from './src/native/RingingState';
import * as AlarmScheduler from './src/native/AlarmScheduler';
import { loadAlarms, saveAlarm } from './src/storage/alarmStore';
import { scheduleAlarm, ensureExactAlarmPermission, nextOccurrenceForDay, rescheduleNextWeek } from './src/alarms/scheduler';
import RingingScreen from './src/screens/RingingScreen';
import AlarmListScreen from './src/screens/AlarmListScreen';
import type { Weekday } from './src/types/Alarm';

const Stack = createNativeStackNavigator();

async function beginRinging(
  alarmId: string,
  day: Weekday,
  setRinging: (s: RingingState.RingingStateData) => void,
) {
  await AlarmScheduler.clearLaunchAlarm();
  const alarms = await loadAlarms();
  const alarm = alarms.find(a => a.id === alarmId);
  if (!alarm) return;
  await rescheduleNextWeek(alarmId, day, alarm.time);
  const useMathFallback = !(await StepCounter.isAvailable());
  const state: RingingState.RingingStateData = {
    alarmId: alarm.id,
    stepGoal: alarm.stepGoal,
    audioUri: alarm.audioUri,
    useMathFallback,
  };
  await RingingState.setState(state);
  setRinging(state);
}

function App() {
  const isDarkMode = useColorScheme() === 'dark';
  const [ringing, setRinging] = useState<RingingState.RingingStateData | null>(null);

  // Bumped every time this needs re-checking, since Android's onNewIntent
  // (how a still-running MainActivity learns about a new alarm firing) has
  // no automatic bridge to a mounted React tree — an effect with an empty
  // dependency array only ever runs once, on the original mount, and would
  // silently miss every later alarm fired while the app was merely
  // backgrounded/locked rather than fully killed. AppState becoming
  // 'active' again is what actually signals "check now."
  const [checkTrigger, setCheckTrigger] = useState(0);
  const appState = useRef(AppState.currentState);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', nextState => {
      if (appState.current !== 'active' && nextState === 'active') {
        setCheckTrigger(n => n + 1);
      }
      appState.current = nextState;
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    // Cold start via reboot (BootReceiver) or an already-fired alarm: trust
    // persisted state first, since it survives process death.
    RingingState.getState().then(existing => {
      if (existing) {
        setRinging(existing);
        return;
      }
      // Cold start, or a still-running app brought back via onNewIntent, from
      // AlarmFireReceiver's startActivity launch.
      AlarmScheduler.getLaunchAlarm().then(launch => {
        if (launch) {
          beginRinging(launch.alarmId, launch.day as Weekday, setRinging);
        }
      });
    });
  }, [checkTrigger]);

  function onDismissed() {
    setRinging(null);
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      {ringing ? (
        <RingingScreen
          alarmId={ringing.alarmId}
          stepGoal={ringing.stepGoal}
          audioUri={ringing.audioUri}
          onDismissed={onDismissed}
        />
      ) : (
        <NavigationContainer>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="AlarmList" component={AlarmListScreen} />
            <Stack.Screen name="AlarmForm" component={AlarmFormStub} />
            <Stack.Screen name="Debug" component={DebugScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      )}
    </SafeAreaProvider>
  );
}

// TEMPORARY: AlarmFormScreen doesn't exist until Task 11.
function AlarmFormStub() {
  return null;
}

function DebugScreen() {
  const safeAreaInsets = useSafeAreaInsets();
  const [steps, setSteps] = useState<number | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);

  // TEMPORARY debug UI for Task 4 (native step counter) manual verification.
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
  // verification.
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

  // TEMPORARY debug UI for Task 6 (alarm scheduling) manual verification.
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
    const alarm = {
      id: 'debug-scheduled-alarm',
      time,
      days: [day],
      enabled: true,
      audioUri: '',
      stepGoal: 5,
    };
    // Debug-only: beginRinging() looks the firing alarm up in the real store
    // by id, so the test alarm needs to actually be saved there too.
    await saveAlarm(alarm as any);
    await scheduleAlarm(alarm as any);
  }

  const [debugInfo, setDebugInfo] = useState<string>('-');
  async function testDebugLaunchAndStore() {
    const launch = await AlarmScheduler.getLaunchAlarm();
    const alarms = await loadAlarms();
    setDebugInfo(`launch=${JSON.stringify(launch)} store=${JSON.stringify(alarms)}`);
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
        <Button title="Ver launchAlarm + store" onPress={testDebugLaunchAndStore} />
        <Text>{debugInfo}</Text>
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
