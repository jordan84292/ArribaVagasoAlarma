/**
 * Arriba Vagaso
 * @format
 */

import { useEffect, useRef, useState } from 'react';
import { AppState, StatusBar, StyleSheet, useColorScheme, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as StepCounter from './src/native/StepCounter';
import * as RingingState from './src/native/RingingState';
import * as RingingServiceControl from './src/native/RingingService';
import * as AlarmScheduler from './src/native/AlarmScheduler';
import { loadAlarms, saveAlarm } from './src/storage/alarmStore';
import { isOnboardingComplete } from './src/storage/onboarding';
import { rescheduleAll, rescheduleNextWeek, ONCE_TAG } from './src/alarms/scheduler';
import RingingScreen from './src/screens/RingingScreen';
import AlarmListScreen from './src/screens/AlarmListScreen';
import AlarmFormScreen from './src/screens/AlarmFormScreen';
import OnboardingScreen from './src/screens/OnboardingScreen';
import type { Weekday } from './src/types/Alarm';

const Stack = createNativeStackNavigator();

async function beginRinging(
  alarmId: string,
  day: string,
  setRinging: (s: RingingState.RingingStateData) => void,
) {
  await AlarmScheduler.clearLaunchAlarm();
  const alarms = await loadAlarms();
  const alarm = alarms.find(a => a.id === alarmId);
  if (!alarm) return;
  if (day === ONCE_TAG) {
    // No days picked means "ring once" — turn it off instead of rearming
    // for next week, so it doesn't silently start repeating daily.
    await saveAlarm({ ...alarm, enabled: false });
  } else {
    await rescheduleNextWeek(alarmId, day as Weekday, alarm.time);
  }
  const useMathFallback = !(await StepCounter.isAvailable());
  const state: RingingState.RingingStateData = {
    alarmId: alarm.id,
    day,
    stepGoal: alarm.stepGoal,
    audioUri: alarm.audioUri,
    useMathFallback,
  };
  await RingingState.setState(state);
  // From here on, the native foreground service owns the sound + step
  // counting — it keeps ringing even if this app gets closed or the JS
  // side dies, which nothing driven from RingingScreen alone could do.
  await RingingServiceControl.start(alarm.stepGoal, alarm.audioUri);
  setRinging(state);
}

function App() {
  const isDarkMode = useColorScheme() === 'dark';
  const [ringing, setRinging] = useState<RingingState.RingingStateData | null>(null);
  const [initialRoute, setInitialRoute] = useState<'Onboarding' | 'AlarmList' | null>(null);

  useEffect(() => {
    isOnboardingComplete().then(complete => {
      setInitialRoute(complete ? 'AlarmList' : 'Onboarding');
    });
  }, []);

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
        // Safety net, not the normal path: the service is almost always
        // already running by now (started when the alarm first fired, or
        // by BootReceiver after a reboot) — this just re-arms it in the
        // rare case it isn't (e.g. the whole app was force-stopped from
        // Android Settings, which also kills foreground services but
        // leaves this persisted state behind). Idempotent if already running.
        RingingServiceControl.start(existing.stepGoal, existing.audioUri);
        setRinging(existing);
        // This branch bypasses beginRinging entirely, which is the ONLY
        // other place rescheduleNextWeek gets called — without this, any
        // ring that reaches this safety net (any teardown that skips
        // RingingService.stopRinging(), e.g. a force-stop or the OS
        // reclaiming the process) leaves that weekday permanently
        // un-rearmed, and since this same stale persisted state keeps
        // matching on every later app-active check, every subsequent
        // weekday's ring falls into this branch too — silently killing the
        // whole alarm for good after just one abnormal dismissal.
        if (existing.day !== ONCE_TAG) {
          loadAlarms().then(alarms => {
            const alarm = alarms.find(a => a.id === existing.alarmId);
            if (!alarm) return;
            rescheduleNextWeek(existing.alarmId, existing.day as Weekday, alarm.time).catch(e => {
              console.warn('Safety-net reschedule failed for', existing.alarmId, existing.day, e);
            });
          });
        }
        return;
      }
      // Cold start, or a still-running app brought back via onNewIntent, from
      // AlarmFireReceiver's startActivity launch.
      AlarmScheduler.getLaunchAlarm().then(launch => {
        if (launch) {
          beginRinging(launch.alarmId, launch.day, setRinging);
        } else {
          // Android wipes every AlarmManager entry on reboot, and nothing
          // else restores them — BootReceiver launches this same cold-start
          // path specifically so this branch runs and re-arms whatever is
          // still enabled in storage. Also runs on every ordinary
          // background->active transition (see checkTrigger above), not
          // just reboot — caught explicitly so a transient failure (e.g.
          // exact-alarm permission revoked by the OS) logs instead of
          // becoming a silent unhandled rejection.
          loadAlarms()
            .then(rescheduleAll)
            .catch(e => console.warn('rescheduleAll failed', e));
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
      ) : initialRoute === null ? (
        <View style={styles.container} />
      ) : (
        <NavigationContainer>
          <Stack.Navigator
            initialRouteName={initialRoute}
            screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Onboarding" component={OnboardingScreen} />
            <Stack.Screen name="AlarmList" component={AlarmListScreen} />
            <Stack.Screen name="AlarmForm" component={AlarmFormScreen} />
          </Stack.Navigator>
        </NavigationContainer>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

export default App;
