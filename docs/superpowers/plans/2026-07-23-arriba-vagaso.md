# Arriba Vagaso Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Android step-goal alarm app "Arriba Vagaso" — an alarm that only stops once the user walks a configured number of steps (or answers 10 math questions on devices without a step sensor), survives reboot, and resists uninstallation.

**Architecture:** React Native bare workflow (Android only). notifee provides the full-screen alarm notification + foreground service. AsyncStorage holds the alarm list. Three small native Kotlin modules cover what notifee/RN can't: the step-counter sensor bridge, the device-admin receiver/activation flow, and boot-resume (backed by a native SharedPreferences file so it's readable before the JS engine starts).

**Tech Stack:** React Native (bare), TypeScript, Kotlin (Android native modules), notifee, react-native-sound, @react-native-async-storage/async-storage, @react-native-documents/picker, Jest + @testing-library/react-native.

## Global Constraints

- Android only — do not add iOS-specific code or configuration.
- No backend, no remote database — all persistence is local (AsyncStorage or native SharedPreferences).
- Application ID: `com.arribavagaso.app`. Kotlin package root: `android/app/src/main/java/com/arribavagaso/app/`.
- No cancel/dismiss button anywhere on the ringing screen — the only exits are "step goal reached" or "math quiz completed."
- Every native module method that returns data to JS must be a Promise-based method (standard RN native module convention) unless it's an event stream (step updates), which uses `DeviceEventEmitter`.
- Testing is manual, on the user's real Android device via a debug APK, for anything touching sensors, exact alarms, full-screen intents, device admin, or boot — per the design spec. Pure-logic TypeScript (data validation, math quiz generation) gets real Jest unit tests.

---

## File Structure

```
ArribaVagaso/
  App.tsx                                    # navigation root, boot-resume check
  src/
    types/Alarm.ts                           # Alarm, Weekday types
    storage/alarmStore.ts                    # AsyncStorage CRUD + conflict validation
    storage/alarmStore.test.ts
    logic/mathQuiz.ts                        # fallback quiz generator/checker
    logic/mathQuiz.test.ts
    native/StepCounter.ts                    # JS wrapper over native StepCounterModule
    native/RingingState.ts                   # JS wrapper over native RingingStateModule
    native/DeviceAdmin.ts                    # JS wrapper over native DeviceAdminModule
    alarms/scheduler.ts                      # notifee scheduling (schedule/cancel/reschedule)
    screens/AlarmListScreen.tsx               # reference-design alarm list, day/night theme
    screens/AlarmFormScreen.tsx                # create/edit alarm
    screens/RingingScreen.tsx                  # full-screen ringing UI, steps or math fallback
    screens/OnboardingScreen.tsx                # first-launch permission walkthrough
  android/app/src/main/java/com/arribavagaso/app/
    StepCounterModule.kt
    StepCounterPackage.kt
    RingingStateModule.kt
    RingingStatePackage.kt
    DeviceAdminModule.kt
    DeviceAdminPackage.kt
    VagasoDeviceAdminReceiver.kt
    BootReceiver.kt
  android/app/src/main/res/xml/device_admin.xml
  android/app/src/main/AndroidManifest.xml    # modified
```

---

### Task 1: Scaffold the React Native bare project

**Files:**
- Create: entire RN CLI output under `ArribaVagaso/` (root project files, `android/`, `ios/`, `App.tsx`, `package.json`)
- Test: manual, on real device

**Interfaces:**
- Produces: a running RN bare app named `ArribaVagaso` with `applicationId com.arribavagaso.app`, launchable via `npx react-native run-android`.

- [ ] **Step 1: Run the RN CLI init inside the existing project folder**

The `ArribaVagaso/` folder already has `design/` and `docs/` from the design phase — init into a temp folder and merge, so the CLI doesn't complain about a non-empty directory:

```bash
cd C:/Users/Ingles/Desktop/Proyectos
npx react-native@latest init ArribaVagasoTmp --package-name com.arribavagaso.app
```

```bash
# merge: move everything except design/ and docs/ (already in ArribaVagaso) into ArribaVagaso/
cd C:/Users/Ingles/Desktop/Proyectos
rsync -a --exclude='.git' ArribaVagasoTmp/ ArribaVagaso/
rm -rf ArribaVagasoTmp
```

- [ ] **Step 2: Confirm the package name took effect**

Run: `grep -r "applicationId" ArribaVagaso/android/app/build.gradle`
Expected: `applicationId "com.arribavagaso.app"`

- [ ] **Step 3: Install JS dependencies**

```bash
cd ArribaVagaso
npm install @react-native-async-storage/async-storage react-native-sound @react-native-documents/picker @notifee/react-native
npm install --save-dev @react-native/jest-preset
```

(`@react-native/jest-preset` isn't a transitive dependency of anything else in the template despite `jest.config.js` referencing it out of the box — install it explicitly or `npx jest` fails immediately with "Preset @react-native/jest-preset not found".)

- [ ] **Step 4: Fix `transformIgnorePatterns` for `@react-native-async-storage` (and later, `@react-native-documents`)**

The default preset's `transformIgnorePatterns` only whitelists `react-native`/`@react-native(-community)` packages for transformation; `@react-native-async-storage/async-storage` ships untranspiled ESM and needs to be added explicitly, or every test that imports it fails with `SyntaxError: Cannot use import statement outside a module`. `@react-native-documents/picker`, `@react-navigation/*` (Task 10), and `uuid` (Task 11) have the same problem — add all four now to avoid repeated round-trips. Replace the contents of `jest.config.js`:

```javascript
module.exports = {
  preset: '@react-native/jest-preset',
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native-async-storage|@react-native-documents|@react-navigation|uuid)/)',
  ],
};
```

- [ ] **Step 5: On this machine specifically — pin Gradle to JDK 21, not the system JDK 25**

The system `java` on this machine is JDK 25, which is too new for the Android Gradle Plugin's prefab tooling here: a JDK 25 "restricted native access" warning gets printed to a subprocess's output stream and AGP's log parser (`GeneratePrefabPackagesKt.reportErrors`) misreads it as a fatal build error, failing `configureCMakeDebug[<abi>]` on every ABI. Point Gradle at Android Studio's bundled JBR (JDK 21) instead by adding this line to `android/gradle.properties`:

```
org.gradle.java.home=C\:\\Program Files\\Android\\Android Studio\\jbr
```

(Adjust the path if Android Studio is installed elsewhere, or if a different real device/environment has a JDK 17–21 already on `PATH` this step may not be needed at all — check `java -version` first.)

- [ ] **Step 6: On this machine specifically — pin the CMake version used for native builds**

The Android SDK here has `cmake/3.31.6` present but renamed to `cmake/3.31.6.disabled` (pre-existing state, not something this plan changes) alongside a working `cmake/3.22.1`. AGP's SDK component scanner still treats 3.31.6 as "the newest installed" and tries to use it, producing an inconsistent-location error and failing the same `configureCMakeDebug` task. Pin the app module to the version that's actually intact, in `android/app/build.gradle`'s `defaultConfig` block:

```groovy
defaultConfig {
    applicationId "com.arribavagaso.app"
    minSdkVersion rootProject.ext.minSdkVersion
    targetSdkVersion rootProject.ext.targetSdkVersion
    versionCode 1
    versionName "1.0"
    externalNativeBuild {
        cmake {
            version "3.22.1"
        }
    }
}
```

- [ ] **Step 7: Build and run on the connected real Android device**

```bash
cd ArribaVagaso
npx react-native run-android
```

If `run-android` itself fails to invoke `gradlew.bat` from this shell (a Git-Bash/Windows quoting issue, unrelated to the app), run the equivalent Gradle command directly instead and launch manually:

```bash
cd android
./gradlew app:installDebug -PreactNativeDevServerPort=8081
cd ..
adb reverse tcp:8081 tcp:8081
npx react-native start &
adb shell am start -n com.arribavagaso.app/.MainActivity
```

Expected: the stock RN welcome screen launches on the user's phone (via USB debugging or wireless adb — coordinate with the user for how the device is connected; if the phone's screen is asleep/locked you won't see it over adb alone — ask the user to unlock it and confirm).

- [ ] **Step 8: Commit**

```bash
cd ArribaVagaso
git add -A
git commit -m "Scaffold React Native bare project"
```

---

### Task 2: Alarm types and AsyncStorage-backed store with conflict validation

**Files:**
- Create: `src/types/Alarm.ts`
- Create: `src/storage/alarmStore.ts`
- Test: `src/storage/alarmStore.test.ts`

**Interfaces:**
- Consumes: `@react-native-async-storage/async-storage` (installed in Task 1).
- Produces:
  - `type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'`
  - `interface Alarm { id: string; time: string; days: Weekday[]; enabled: boolean; audioUri: string; stepGoal: number }`
  - `hasConflict(alarms: Alarm[], candidate: Alarm): boolean`
  - `class ConflictError extends Error`
  - `loadAlarms(): Promise<Alarm[]>`
  - `saveAlarm(alarm: Alarm): Promise<void>` (throws `ConflictError` on collision)
  - `deleteAlarm(id: string): Promise<void>`

- [ ] **Step 1: Write `src/types/Alarm.ts`**

```typescript
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface Alarm {
  id: string;
  time: string; // "HH:mm", 24h
  days: Weekday[];
  enabled: boolean;
  audioUri: string;
  stepGoal: number;
}
```

- [ ] **Step 2: Write the failing test for conflict detection**

```typescript
// src/storage/alarmStore.test.ts
import {hasConflict, ConflictError} from './alarmStore';
import type {Alarm} from '../types/Alarm';

const base: Alarm = {
  id: '1',
  time: '07:00',
  days: ['mon', 'tue'],
  enabled: true,
  audioUri: 'file://a.mp3',
  stepGoal: 50,
};

test('flags a conflict when time and a day overlap with another enabled alarm', () => {
  const candidate: Alarm = {...base, id: '2', days: ['tue', 'wed']};
  expect(hasConflict([base], candidate)).toBe(true);
});

test('no conflict when the day does not overlap', () => {
  const candidate: Alarm = {...base, id: '2', days: ['wed']};
  expect(hasConflict([base], candidate)).toBe(false);
});

test('no conflict when the existing alarm is disabled', () => {
  const disabled: Alarm = {...base, enabled: false};
  const candidate: Alarm = {...base, id: '2'};
  expect(hasConflict([disabled], candidate)).toBe(false);
});

test('editing an alarm does not conflict with itself', () => {
  const candidate: Alarm = {...base};
  expect(hasConflict([base], candidate)).toBe(false);
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx jest src/storage/alarmStore.test.ts`
Expected: FAIL — `alarmStore` module doesn't exist yet.

- [ ] **Step 4: Write `src/storage/alarmStore.ts`**

```typescript
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {Alarm} from '../types/Alarm';

const STORAGE_KEY = 'arriba_vagaso_alarms';

export class ConflictError extends Error {
  constructor() {
    super('An enabled alarm already exists at this time on an overlapping day');
    this.name = 'ConflictError';
  }
}

export function hasConflict(alarms: Alarm[], candidate: Alarm): boolean {
  if (!candidate.enabled) {
    return false;
  }
  return alarms.some(
    existing =>
      existing.id !== candidate.id &&
      existing.enabled &&
      existing.time === candidate.time &&
      existing.days.some(day => candidate.days.includes(day)),
  );
}

export async function loadAlarms(): Promise<Alarm[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  return raw ? (JSON.parse(raw) as Alarm[]) : [];
}

async function persist(alarms: Alarm[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(alarms));
}

export async function saveAlarm(alarm: Alarm): Promise<void> {
  const alarms = await loadAlarms();
  if (hasConflict(alarms, alarm)) {
    throw new ConflictError();
  }
  const next = alarms.filter(a => a.id !== alarm.id);
  next.push(alarm);
  await persist(next);
}

export async function deleteAlarm(id: string): Promise<void> {
  const alarms = await loadAlarms();
  await persist(alarms.filter(a => a.id !== id));
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx jest src/storage/alarmStore.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 6: Commit**

```bash
git add src/types/Alarm.ts src/storage/alarmStore.ts src/storage/alarmStore.test.ts jest.config.js
git commit -m "Add alarm store with conflict validation"
```

---

### Task 3: Math quiz fallback logic

**Files:**
- Create: `src/logic/mathQuiz.ts`
- Test: `src/logic/mathQuiz.test.ts`

**Interfaces:**
- Produces:
  - `interface MathQuestion { a: number; b: number; op: '+' | '-'; answer: number }`
  - `generateMathQuiz(count?: number): MathQuestion[]` (default `count = 10`)
  - `checkAnswer(question: MathQuestion, given: number): boolean`

- [ ] **Step 1: Write the failing test**

```typescript
// src/logic/mathQuiz.test.ts
import {generateMathQuiz, checkAnswer} from './mathQuiz';

test('generates the requested number of questions', () => {
  expect(generateMathQuiz(10)).toHaveLength(10);
});

test('every question has a correct precomputed answer', () => {
  const quiz = generateMathQuiz(20);
  for (const q of quiz) {
    const expected = q.op === '+' ? q.a + q.b : q.a - q.b;
    expect(q.answer).toBe(expected);
  }
});

test('subtraction never produces a negative operand pairing (a >= b)', () => {
  const quiz = generateMathQuiz(50);
  for (const q of quiz.filter(q => q.op === '-')) {
    expect(q.a).toBeGreaterThanOrEqual(q.b);
  }
});

test('checkAnswer validates against the precomputed answer', () => {
  const q = {a: 4, b: 2, op: '+' as const, answer: 6};
  expect(checkAnswer(q, 6)).toBe(true);
  expect(checkAnswer(q, 5)).toBe(false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest src/logic/mathQuiz.test.ts`
Expected: FAIL — module doesn't exist.

- [ ] **Step 3: Write `src/logic/mathQuiz.ts`**

```typescript
export interface MathQuestion {
  a: number;
  b: number;
  op: '+' | '-';
  answer: number;
}

function randomInt(max: number): number {
  return Math.floor(Math.random() * (max + 1));
}

export function generateMathQuiz(count = 10): MathQuestion[] {
  const questions: MathQuestion[] = [];
  for (let i = 0; i < count; i++) {
    const op: '+' | '-' = Math.random() < 0.5 ? '+' : '-';
    if (op === '+') {
      const a = randomInt(50);
      const b = randomInt(50);
      questions.push({a, b, op, answer: a + b});
    } else {
      const a = randomInt(50);
      const b = randomInt(a); // ensures a >= b, no negative results
      questions.push({a, b, op, answer: a - b});
    }
  }
  return questions;
}

export function checkAnswer(question: MathQuestion, given: number): boolean {
  return given === question.answer;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest src/logic/mathQuiz.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/logic/mathQuiz.ts src/logic/mathQuiz.test.ts
git commit -m "Add math quiz fallback logic"
```

---

### Task 4: Native step counter module (Kotlin)

**Files:**
- Create: `android/app/src/main/java/com/arribavagaso/app/StepCounterModule.kt`
- Create: `android/app/src/main/java/com/arribavagaso/app/StepCounterPackage.kt`
- Modify: `android/app/src/main/java/com/arribavagaso/app/MainApplication.kt` (register package)
- Modify: `android/app/src/main/AndroidManifest.xml` (add `ACTIVITY_RECOGNITION` permission)
- Create: `src/native/StepCounter.ts`
- Test: manual, on real device

**Interfaces:**
- Produces (native, exposed to JS as `NativeModules.StepCounter`):
  - `isAvailable(): Promise<boolean>`
  - `startCounting(): Promise<void>` — begins listening, emits `StepCounter:update` events with `{steps: number}` (cumulative steps since this call)
  - `stopCounting(): Promise<void>`
- Produces (JS wrapper, `src/native/StepCounter.ts`):
  - `isAvailable(): Promise<boolean>`
  - `start(onStep: (steps: number) => void): Promise<void>`
  - `stop(): void`

- [ ] **Step 1: Write `StepCounterModule.kt`**

```kotlin
package com.arribavagaso.app

import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule

class StepCounterModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), SensorEventListener {

    private val sensorManager =
        reactContext.getSystemService(android.content.Context.SENSOR_SERVICE) as SensorManager
    private var baseline: Float? = null
    private var listening = false

    override fun getName() = "StepCounter"

    @ReactMethod
    fun isAvailable(promise: Promise) {
        val sensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
        promise.resolve(sensor != null)
    }

    @ReactMethod
    fun startCounting(promise: Promise) {
        val sensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
        if (sensor == null) {
            promise.reject("NO_SENSOR", "Device has no step counter sensor")
            return
        }
        baseline = null
        listening = true
        sensorManager.registerListener(this, sensor, SensorManager.SENSOR_DELAY_NORMAL)
        promise.resolve(null)
    }

    @ReactMethod
    fun stopCounting(promise: Promise) {
        listening = false
        sensorManager.unregisterListener(this)
        promise.resolve(null)
    }

    override fun onSensorChanged(event: SensorEvent) {
        if (!listening) return
        val total = event.values[0]
        if (baseline == null) {
            baseline = total
        }
        val stepsSinceStart = (total - (baseline ?: total)).toInt()
        val params = Arguments.createMap()
        params.putInt("steps", stepsSinceStart)
        reactApplicationContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("StepCounter:update", params)
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
}
```

- [ ] **Step 2: Write `StepCounterPackage.kt`**

```kotlin
package com.arribavagaso.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class StepCounterPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(StepCounterModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
```

- [ ] **Step 3: Register the package in `MainApplication.kt`**

Modify the `getPackages()` override to append `StepCounterPackage()` to the returned list (keep the existing `PackageList(this).packages` line, just add to it):

```kotlin
override fun getPackages(): List<ReactPackage> =
    PackageList(this).packages.apply {
        add(StepCounterPackage())
    }
```

- [ ] **Step 4: Add the permission to `AndroidManifest.xml`**

```xml
<uses-permission android:name="android.permission.ACTIVITY_RECOGNITION" />
```

- [ ] **Step 5: Write the JS wrapper `src/native/StepCounter.ts`**

```typescript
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
```

- [ ] **Step 6: Build and manually verify on the real device**

Run: `npx react-native run-android`

Add a temporary debug button in `App.tsx` (removed in Task 8 once `RingingScreen` exists) that calls `start(steps => console.log('steps', steps))`, walk a few steps holding the phone, and confirm the Metro log shows increasing step counts.

- [ ] **Step 7: Commit**

```bash
git add android/app/src/main/java/com/arribavagaso/app/StepCounterModule.kt \
        android/app/src/main/java/com/arribavagaso/app/StepCounterPackage.kt \
        android/app/src/main/java/com/arribavagaso/app/MainApplication.kt \
        android/app/src/main/AndroidManifest.xml \
        src/native/StepCounter.ts
git commit -m "Add native step counter module"
```

---

### Task 5: Native ringing-state module (SharedPreferences bridge for boot-resume)

**Files:**
- Create: `android/app/src/main/java/com/arribavagaso/app/RingingStateModule.kt`
- Create: `android/app/src/main/java/com/arribavagaso/app/RingingStatePackage.kt`
- Modify: `android/app/src/main/java/com/arribavagaso/app/MainApplication.kt`
- Create: `src/native/RingingState.ts`
- Test: manual, on real device

**Interfaces:**
- Produces (native `NativeModules.RingingState`):
  - `setState(alarmId: String, stepGoal: Double, audioUri: String, useMathFallback: Boolean): Promise<void>`
  - `clearState(): Promise<void>`
  - `getState(): Promise<ReadableMap?>` — resolves `null` or `{alarmId, stepGoal, audioUri, useMathFallback}`
- Produces (JS wrapper `src/native/RingingState.ts`):
  - `interface RingingStateData { alarmId: string; stepGoal: number; audioUri: string; useMathFallback: boolean }`
  - `setState(data: RingingStateData): Promise<void>`
  - `clearState(): Promise<void>`
  - `getState(): Promise<RingingStateData | null>`
- Both `BootReceiver` (Task 7) and this module read/write the same SharedPreferences file (`"vagaso_ringing_state"`, key `"current"`), so boot can detect an interrupted alarm before the JS engine starts.

- [ ] **Step 1: Write `RingingStateModule.kt`**

```kotlin
package com.arribavagaso.app

import com.facebook.react.bridge.*
import org.json.JSONObject

const val RINGING_PREFS = "vagaso_ringing_state"
const val RINGING_KEY = "current"

class RingingStateModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "RingingState"

    private fun prefs() =
        reactApplicationContext.getSharedPreferences(RINGING_PREFS, android.content.Context.MODE_PRIVATE)

    @ReactMethod
    fun setState(
        alarmId: String,
        stepGoal: Double,
        audioUri: String,
        useMathFallback: Boolean,
        promise: Promise,
    ) {
        val json = JSONObject()
        json.put("alarmId", alarmId)
        json.put("stepGoal", stepGoal)
        json.put("audioUri", audioUri)
        json.put("useMathFallback", useMathFallback)
        prefs().edit().putString(RINGING_KEY, json.toString()).apply()
        promise.resolve(null)
    }

    @ReactMethod
    fun clearState(promise: Promise) {
        prefs().edit().remove(RINGING_KEY).apply()
        promise.resolve(null)
    }

    @ReactMethod
    fun getState(promise: Promise) {
        val raw = prefs().getString(RINGING_KEY, null)
        if (raw == null) {
            promise.resolve(null)
            return
        }
        val json = JSONObject(raw)
        val map = Arguments.createMap()
        map.putString("alarmId", json.getString("alarmId"))
        map.putDouble("stepGoal", json.getDouble("stepGoal"))
        map.putString("audioUri", json.getString("audioUri"))
        map.putBoolean("useMathFallback", json.getBoolean("useMathFallback"))
        promise.resolve(map)
    }
}
```

- [ ] **Step 2: Write `RingingStatePackage.kt`**

```kotlin
package com.arribavagaso.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class RingingStatePackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(RingingStateModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
```

- [ ] **Step 3: Register the package in `MainApplication.kt`**

```kotlin
override fun getPackages(): List<ReactPackage> =
    PackageList(this).packages.apply {
        add(StepCounterPackage())
        add(RingingStatePackage())
    }
```

- [ ] **Step 4: Write the JS wrapper `src/native/RingingState.ts`**

```typescript
import {NativeModules} from 'react-native';

const {RingingState: Native} = NativeModules;

export interface RingingStateData {
  alarmId: string;
  stepGoal: number;
  audioUri: string;
  useMathFallback: boolean;
}

export function setState(data: RingingStateData): Promise<void> {
  return Native.setState(data.alarmId, data.stepGoal, data.audioUri, data.useMathFallback);
}

export function clearState(): Promise<void> {
  return Native.clearState();
}

export function getState(): Promise<RingingStateData | null> {
  return Native.getState();
}
```

- [ ] **Step 5: Build and manually verify**

Run: `npx react-native run-android`. From the Metro/dev console (e.g. a temporary debug button), call `setState(...)` then `getState()` and confirm the same object comes back. Force-stop and relaunch the app and confirm `getState()` still returns it (proves it survives process death, since it's not backed by JS memory).

- [ ] **Step 6: Commit**

```bash
git add android/app/src/main/java/com/arribavagaso/app/RingingStateModule.kt \
        android/app/src/main/java/com/arribavagaso/app/RingingStatePackage.kt \
        android/app/src/main/java/com/arribavagaso/app/MainApplication.kt \
        src/native/RingingState.ts
git commit -m "Add native ringing-state persistence module"
```

---

### Task 6: Native alarm scheduling (AlarmManager + BroadcastReceiver)

**Files:**
- Create: `android/app/src/main/java/com/arribavagaso/app/AlarmSchedulerModule.kt`
- Create: `android/app/src/main/java/com/arribavagaso/app/AlarmSchedulerPackage.kt`
- Create: `android/app/src/main/java/com/arribavagaso/app/AlarmFireReceiver.kt`
- Modify: `android/app/src/main/java/com/arribavagaso/app/MainApplication.kt` (register package)
- Modify: `android/app/src/main/java/com/arribavagaso/app/MainActivity.kt` (wake screen when launched for an alarm — see below)
- Modify: `android/app/src/main/AndroidManifest.xml` (register receiver, `SCHEDULE_EXACT_ALARM` + `WAKE_LOCK` permissions)
- Create: `src/native/AlarmScheduler.ts`
- Create: `src/alarms/scheduler.ts`
- Test: manual, on real device (exact alarms can't be meaningfully unit tested)

**Interfaces:**
- Consumes: `Alarm` type (Task 2).
- Produces:
  - `scheduleAlarm(alarm: Alarm): Promise<void>`
  - `cancelAlarm(alarmId: string): Promise<void>`
  - `rescheduleAll(alarms: Alarm[]): Promise<void>`
  - `rescheduleNextWeek(alarmId: string, day: Weekday, time: string): Promise<void>` — called from Task 9's launch handler to keep the weekly cycle going after each ring.
  - `nextOccurrenceForDay(time: string, day: Weekday): Date`
  - `ensureExactAlarmPermission(): Promise<void>`
  - Native `AlarmScheduler.getLaunchAlarm(): Promise<{alarmId: string; day: string} | null>` — Task 9 calls this on app start to detect "was I just launched by the alarm firing?"

> **Why pure native instead of notifee for the firing path:** the original design (see git history) scheduled one-shot notifee trigger notifications with a `fullScreenAction`. Manual device testing (Android 14, real hardware) first found notifee's `repeatFrequency: WEEKLY` pushes the first fire a full week out (fixed by moving to one-shot-per-day triggers, rescheduled on each fire) — but even after that fix, extensive logcat/`dumpsys alarm` verification showed a *reproducible* failure exactly when the alarm fires while the phone has been locked for a while: `NotificationService: Cannot find enqueued record for key: ...` right after the foreground service starts, and the full-screen presentation never appears. The underlying `AlarmManager` timer, the `SCHEDULE_EXACT_ALARM` permission, and the OS's willingness to launch our activity over the keyguard (`BAL_ALLOW_PERMISSION` / `START_DELIVERED_TO_TOP` in `dumpsys`) were all confirmed working — the failure was specifically inside notifee's notification-based trigger path. Removing notifee from this path entirely — `AlarmManager.setExactAndAllowWhileIdle` → a plain `BroadcastReceiver` → `startActivity` on `MainActivity` directly, the same pattern AOSP's own DeskClock alarm app uses — removed the failure point and was confirmed working end-to-end on-device (screen woke from a fully locked/dozing state with no user interaction).

- [ ] **Step 1: Write `AlarmFireReceiver.kt`**

```kotlin
package com.arribavagaso.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class AlarmFireReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val alarmId = intent.getStringExtra("alarmId") ?: return
        val day = intent.getStringExtra("day") ?: return

        val launchIntent = Intent(context, MainActivity::class.java)
        launchIntent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP,
        )
        launchIntent.putExtra("alarmId", alarmId)
        launchIntent.putExtra("day", day)
        context.startActivity(launchIntent)
    }
}
```

- [ ] **Step 2: Write `AlarmSchedulerModule.kt`**

```kotlin
package com.arribavagaso.app

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import com.facebook.react.bridge.*

class AlarmSchedulerModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "AlarmScheduler"

    private fun alarmManager(): AlarmManager =
        reactApplicationContext.getSystemService(android.content.Context.ALARM_SERVICE) as AlarmManager

    private fun pendingIntent(alarmId: String, day: String): PendingIntent {
        val intent = Intent(reactApplicationContext, AlarmFireReceiver::class.java)
        intent.putExtra("alarmId", alarmId)
        intent.putExtra("day", day)
        val requestCode = "$alarmId:$day".hashCode()
        return PendingIntent.getBroadcast(
            reactApplicationContext,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    @ReactMethod
    fun canScheduleExactAlarms(promise: Promise) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            promise.resolve(alarmManager().canScheduleExactAlarms())
        } else {
            promise.resolve(true)
        }
    }

    @ReactMethod
    fun openExactAlarmSettings(promise: Promise) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val intent = Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM)
            intent.data = android.net.Uri.parse("package:" + reactApplicationContext.packageName)
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            reactApplicationContext.startActivity(intent)
        }
        promise.resolve(null)
    }

    @ReactMethod
    fun schedule(alarmId: String, day: String, timestamp: Double, promise: Promise) {
        alarmManager().setExactAndAllowWhileIdle(
            AlarmManager.RTC_WAKEUP,
            timestamp.toLong(),
            pendingIntent(alarmId, day),
        )
        promise.resolve(null)
    }

    @ReactMethod
    fun cancel(alarmId: String, day: String, promise: Promise) {
        alarmManager().cancel(pendingIntent(alarmId, day))
        promise.resolve(null)
    }

    @ReactMethod
    fun getLaunchAlarm(promise: Promise) {
        val activity = reactApplicationContext.currentActivity
        val alarmId: String? = activity?.intent?.getStringExtra("alarmId")
        val day: String? = activity?.intent?.getStringExtra("day")
        if (alarmId == null || day == null) {
            promise.resolve(null)
            return
        }
        val map = Arguments.createMap()
        map.putString("alarmId", alarmId)
        map.putString("day", day)
        promise.resolve(map)
    }
}
```

- [ ] **Step 3: Write `AlarmSchedulerPackage.kt`**

```kotlin
package com.arribavagaso.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class AlarmSchedulerPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(AlarmSchedulerModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
```

- [ ] **Step 4: Register the package in `MainApplication.kt`**

```kotlin
override fun getPackages(): List<ReactPackage> =
    PackageList(this).packages.apply {
        add(StepCounterPackage())
        add(RingingStatePackage())
        add(DeviceAdminPackage())
        add(AlarmSchedulerPackage())
    }
```

- [ ] **Step 5: Register the receiver and permissions in `AndroidManifest.xml`**

```xml
<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />
<uses-permission android:name="android.permission.WAKE_LOCK" />
```

Add inside `<application>`:

```xml
<receiver
    android:name=".AlarmFireReceiver"
    android:exported="false" />
```

- [ ] **Step 6: Make `MainActivity` force-wake the screen when launched for an alarm**

`showWhenLocked`/`turnScreenOn` manifest attributes on their own weren't reliably honored on the test device's OEM power stack — an explicit `WakeLock` plus window flags, applied whenever the launching intent carries an `alarmId` extra, closed the gap. Because `MainActivity` uses `launchMode="singleTask"`, a relaunch while already running goes through `onNewIntent`, not `onCreate` — both must call the same wake logic:

```kotlin
package com.arribavagaso.app

import android.content.Intent
import android.os.Bundle
import android.os.PowerManager
import android.view.WindowManager
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

  override fun getMainComponentName(): String = "ArribaVagaso"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    wakeUpIfAlarmLaunch()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    wakeUpIfAlarmLaunch()
  }

  private fun wakeUpIfAlarmLaunch() {
    if (intent?.getStringExtra("alarmId") == null) return
    window.addFlags(
      WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
        WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD or
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
        WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
    )
    @Suppress("DEPRECATION")
    val powerManager = getSystemService(POWER_SERVICE) as PowerManager
    @Suppress("DEPRECATION")
    val wakeLock = powerManager.newWakeLock(
      PowerManager.FULL_WAKE_LOCK or
        PowerManager.ACQUIRE_CAUSES_WAKEUP or
        PowerManager.ON_AFTER_RELEASE,
      "ArribaVagaso:AlarmWakeLock",
    )
    wakeLock.acquire(60_000L)
  }
}
```

(Also keep `android:showWhenLocked="true"` and `android:turnScreenOn="true"` on the `<activity>` tag in the manifest — belt-and-suspenders, cheap to keep even though the explicit WakeLock is what's load-bearing.)

- [ ] **Step 7: Write the JS wrapper `src/native/AlarmScheduler.ts`**

```typescript
import {NativeModules} from 'react-native';

const {AlarmScheduler: Native} = NativeModules;

export function canScheduleExactAlarms(): Promise<boolean> {
  return Native.canScheduleExactAlarms();
}

export function openExactAlarmSettings(): Promise<void> {
  return Native.openExactAlarmSettings();
}

export function schedule(alarmId: string, day: string, timestamp: number): Promise<void> {
  return Native.schedule(alarmId, day, timestamp);
}

export function cancel(alarmId: string, day: string): Promise<void> {
  return Native.cancel(alarmId, day);
}

export interface LaunchAlarm {
  alarmId: string;
  day: string;
}

export function getLaunchAlarm(): Promise<LaunchAlarm | null> {
  return Native.getLaunchAlarm();
}
```

- [ ] **Step 8: Write `src/alarms/scheduler.ts`**

```typescript
import * as AlarmScheduler from '../native/AlarmScheduler';
import type {Alarm, Weekday} from '../types/Alarm';

const WEEKDAY_INDEX: Record<Weekday, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

const ALL_DAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export async function ensureExactAlarmPermission(): Promise<void> {
  const granted = await AlarmScheduler.canScheduleExactAlarms();
  if (!granted) {
    await AlarmScheduler.openExactAlarmSettings();
  }
}

export function nextOccurrenceForDay(time: string, day: Weekday): Date {
  const [hour, minute] = time.split(':').map(Number);
  const now = new Date();
  for (let offset = 0; offset < 8; offset++) {
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + offset);
    candidate.setHours(hour, minute, 0, 0);
    if (candidate.getDay() === WEEKDAY_INDEX[day] && candidate.getTime() > now.getTime()) {
      return candidate;
    }
  }
  throw new Error('No matching day found for: ' + day);
}

export async function scheduleAlarm(alarm: Alarm): Promise<void> {
  await cancelAlarm(alarm.id);
  if (!alarm.enabled) {
    return;
  }
  for (const day of alarm.days) {
    const timestamp = nextOccurrenceForDay(alarm.time, day).getTime();
    await AlarmScheduler.schedule(alarm.id, day, timestamp);
  }
}

// Called after a day's alarm fires, to keep that day's weekly cycle going.
export async function rescheduleNextWeek(
  alarmId: string,
  day: Weekday,
  time: string,
): Promise<void> {
  const timestamp = nextOccurrenceForDay(time, day).getTime();
  await AlarmScheduler.schedule(alarmId, day, timestamp);
}

export async function cancelAlarm(alarmId: string): Promise<void> {
  for (const day of ALL_DAYS) {
    await AlarmScheduler.cancel(alarmId, day);
  }
}

export async function rescheduleAll(alarms: Alarm[]): Promise<void> {
  for (const alarm of alarms) {
    await scheduleAlarm(alarm);
  }
}
```

- [ ] **Step 9: Manually verify on the real device**

Build a throwaway alarm object with `time` ~1 minute from now and today's weekday in `days`, call `ensureExactAlarmPermission()` then `scheduleAlarm`, lock the phone immediately, and confirm the screen wakes and `MainActivity` comes to front at the expected time with no user interaction.

- [ ] **Step 10: Commit**

```bash
git add android/app/src/main/java/com/arribavagaso/app/AlarmFireReceiver.kt \
        android/app/src/main/java/com/arribavagaso/app/AlarmSchedulerModule.kt \
        android/app/src/main/java/com/arribavagaso/app/AlarmSchedulerPackage.kt \
        android/app/src/main/java/com/arribavagaso/app/MainApplication.kt \
        android/app/src/main/java/com/arribavagaso/app/MainActivity.kt \
        android/app/src/main/AndroidManifest.xml \
        src/native/AlarmScheduler.ts src/alarms/scheduler.ts
git commit -m "Replace notifee alarm triggering with native AlarmManager + BroadcastReceiver"
```

---

### Task 7: Native device admin (uninstall-blocking) module + receiver

**Files:**
- Create: `android/app/src/main/java/com/arribavagaso/app/VagasoDeviceAdminReceiver.kt`
- Create: `android/app/src/main/java/com/arribavagaso/app/DeviceAdminModule.kt`
- Create: `android/app/src/main/java/com/arribavagaso/app/DeviceAdminPackage.kt`
- Create: `android/app/src/main/res/xml/device_admin.xml`
- Modify: `android/app/src/main/java/com/arribavagaso/app/MainApplication.kt`
- Modify: `android/app/src/main/AndroidManifest.xml`
- Create: `src/native/DeviceAdmin.ts`
- Test: manual, on real device

**Interfaces:**
- Produces (native `NativeModules.DeviceAdmin`):
  - `isActive(): Promise<boolean>`
  - `requestActivation(): Promise<void>` — launches the system "Activate device admin app" screen
- Produces (JS wrapper `src/native/DeviceAdmin.ts`):
  - `isActive(): Promise<boolean>`
  - `requestActivation(): Promise<void>`

- [ ] **Step 1: Write `android/app/src/main/res/xml/device_admin.xml`**

```xml
<?xml version="1.0" encoding="utf-8"?>
<device-admin xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-policies>
        <limit-password />
    </uses-policies>
</device-admin>
```

- [ ] **Step 2: Write `VagasoDeviceAdminReceiver.kt`**

```kotlin
package com.arribavagaso.app

import android.app.admin.DeviceAdminReceiver

class VagasoDeviceAdminReceiver : DeviceAdminReceiver()
```

- [ ] **Step 3: Write `DeviceAdminModule.kt`**

```kotlin
package com.arribavagaso.app

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Intent
import com.facebook.react.bridge.*

class DeviceAdminModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "DeviceAdmin"

    private fun adminComponent(): ComponentName =
        ComponentName(reactApplicationContext, VagasoDeviceAdminReceiver::class.java)

    private fun policyManager(): DevicePolicyManager =
        reactApplicationContext.getSystemService(android.content.Context.DEVICE_POLICY_SERVICE)
            as DevicePolicyManager

    @ReactMethod
    fun isActive(promise: Promise) {
        promise.resolve(policyManager().isAdminActive(adminComponent()))
    }

    @ReactMethod
    fun requestActivation(promise: Promise) {
        val intent = Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
        intent.putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, adminComponent())
        intent.putExtra(
            DevicePolicyManager.EXTRA_ADD_EXPLANATION,
            "Arriba Vagaso necesita este permiso para que no puedas desinstalarla mientras suena la alarma.",
        )
        intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK
        reactApplicationContext.startActivity(intent)
        promise.resolve(null)
    }
}
```

- [ ] **Step 4: Write `DeviceAdminPackage.kt`**

```kotlin
package com.arribavagaso.app

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class DeviceAdminPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(DeviceAdminModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}
```

- [ ] **Step 5: Register the package in `MainApplication.kt`**

```kotlin
override fun getPackages(): List<ReactPackage> =
    PackageList(this).packages.apply {
        add(StepCounterPackage())
        add(RingingStatePackage())
        add(DeviceAdminPackage())
    }
```

- [ ] **Step 6: Register the receiver in `AndroidManifest.xml`**

Add inside `<application>`:

```xml
<receiver
    android:name=".VagasoDeviceAdminReceiver"
    android:permission="android.permission.BIND_DEVICE_ADMIN"
    android:exported="true">
    <meta-data
        android:name="android.app.device_admin"
        android:resource="@xml/device_admin" />
    <intent-filter>
        <action android:name="android.app.action.DEVICE_ADMIN_ENABLED" />
    </intent-filter>
</receiver>
```

- [ ] **Step 7: Write the JS wrapper `src/native/DeviceAdmin.ts`**

```typescript
import {NativeModules} from 'react-native';

const {DeviceAdmin: Native} = NativeModules;

export function isActive(): Promise<boolean> {
  return Native.isActive();
}

export function requestActivation(): Promise<void> {
  return Native.requestActivation();
}
```

- [ ] **Step 8: Manually verify on the real device**

Trigger `requestActivation()` from a temporary debug button, confirm the system "Activate device admin app" screen appears, activate it, confirm `isActive()` returns `true`. Then go to Settings → Apps → Arriba Vagaso → Uninstall and confirm Android blocks it until device-admin is deactivated first.

- [ ] **Step 9: Commit**

```bash
git add android/app/src/main/java/com/arribavagaso/app/VagasoDeviceAdminReceiver.kt \
        android/app/src/main/java/com/arribavagaso/app/DeviceAdminModule.kt \
        android/app/src/main/java/com/arribavagaso/app/DeviceAdminPackage.kt \
        android/app/src/main/java/com/arribavagaso/app/MainApplication.kt \
        android/app/src/main/res/xml/device_admin.xml \
        android/app/src/main/AndroidManifest.xml \
        src/native/DeviceAdmin.ts
git commit -m "Add device admin uninstall-blocking module"
```

---

### Task 8: Boot receiver (resume ringing after reboot)

**Files:**
- Create: `android/app/src/main/java/com/arribavagaso/app/BootReceiver.kt`
- Modify: `android/app/src/main/AndroidManifest.xml`
- Test: manual, on real device

**Interfaces:**
- Consumes: the same SharedPreferences file (`vagaso_ringing_state` / key `current`) written by `RingingStateModule` (Task 5).
- Produces: on `BOOT_COMPLETED`, if that key is present, launches `MainActivity` so the JS boot-resume check (Task 9, `App.tsx`) can take over.

- [ ] **Step 1: Write `BootReceiver.kt`**

```kotlin
package com.arribavagaso.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return

        val prefs = context.getSharedPreferences(RINGING_PREFS, Context.MODE_PRIVATE)
        val hasRingingState = prefs.getString(RINGING_KEY, null) != null
        if (!hasRingingState) return

        val launchIntent = Intent(context, MainActivity::class.java)
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        launchIntent.putExtra("resume_ringing", true)
        context.startActivity(launchIntent)
    }
}
```

- [ ] **Step 2: Register the receiver and permission in `AndroidManifest.xml`**

```xml
<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />
```

Add inside `<application>`:

```xml
<receiver
    android:name=".BootReceiver"
    android:exported="true">
    <intent-filter>
        <action android:name="android.intent.action.BOOT_COMPLETED" />
    </intent-filter>
</receiver>
```

- [ ] **Step 3: Manually verify on the real device**

With `RingingStateModule.setState(...)` called (e.g. from the Task 5 debug button) so a ringing-state key exists, reboot the phone. Confirm `MainActivity` auto-launches after boot (visible as the app opening without the user tapping it). Full end-to-end resume (jumping straight to `RingingScreen`) is verified in Task 9 once that screen and the `App.tsx` boot check exist.

- [ ] **Step 4: Commit**

```bash
git add android/app/src/main/java/com/arribavagaso/app/BootReceiver.kt \
        android/app/src/main/AndroidManifest.xml
git commit -m "Add boot receiver to relaunch app after interrupted alarm"
```

---

### Task 9: Ringing screen (full-screen alarm UI, steps/math fallback, audio loop)

**Files:**
- Create: `src/screens/RingingScreen.tsx`
- Modify: `App.tsx` (navigation + boot-resume check + notification-press handling)
- Modify: `android/app/src/main/AndroidManifest.xml` (`MainActivity` needs `android:showWhenLocked="true"` and `android:turnScreenOn="true"`)
- Test: manual, on real device

**Interfaces:**
- Consumes: `StepCounter` (Task 4), `RingingState` (Task 5), `mathQuiz` (Task 3), `react-native-sound`, `parseNotificationId`/`rescheduleNextWeek` (Task 6).
- Produces: `RingingScreen` component, mounted with props `{alarmId: string; stepGoal: number; audioUri: string; onDismissed: () => void}`. Internally decides step-vs-math mode via `StepCounter.isAvailable()`.

> **Why the manifest change:** manual device testing showed the full-screen notification intent *does* bring `MainActivity` to focus over a locked screen (confirmed via `dumpsys` window-focus logs) but nothing becomes visible without `showWhenLocked` — a secure keyguard still covers the activity unless it explicitly opts out of that restriction. `turnScreenOn` additionally wakes a sleeping/off screen so the alarm doesn't stay invisible behind a blank display.

- [ ] **Step 1: Write `src/screens/RingingScreen.tsx`**

```typescript
import React, {useEffect, useRef, useState} from 'react';
import {View, Text, StyleSheet, TextInput, Button} from 'react-native';
import Sound from 'react-native-sound';
import * as StepCounter from '../native/StepCounter';
import * as RingingState from '../native/RingingState';
import {generateMathQuiz, checkAnswer, MathQuestion} from '../logic/mathQuiz';

interface Props {
  alarmId: string;
  stepGoal: number;
  audioUri: string;
  onDismissed: () => void;
}

export default function RingingScreen({alarmId, stepGoal, audioUri, onDismissed}: Props) {
  const [steps, setSteps] = useState(0);
  const [useMath, setUseMath] = useState<boolean | null>(null);
  const [quiz] = useState<MathQuestion[]>(() => generateMathQuiz(10));
  const [quizIndex, setQuizIndex] = useState(0);
  const [answerText, setAnswerText] = useState('');
  const soundRef = useRef<Sound | null>(null);

  useEffect(() => {
    Sound.setCategory('Alarm');
    const sound = new Sound(audioUri, '', error => {
      if (!error) {
        sound.setNumberOfLoops(-1);
        sound.play();
      }
    });
    soundRef.current = sound;

    StepCounter.isAvailable().then(available => {
      setUseMath(!available);
      if (available) {
        StepCounter.start(setSteps);
      }
    });

    return () => {
      soundRef.current?.stop();
      soundRef.current?.release();
      StepCounter.stop();
    };
  }, [audioUri]);

  useEffect(() => {
    if (useMath === false && steps >= stepGoal) {
      dismiss();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, useMath]);

  async function dismiss() {
    soundRef.current?.stop();
    StepCounter.stop();
    await RingingState.clearState();
    onDismissed();
  }

  function submitAnswer() {
    const question = quiz[quizIndex];
    if (checkAnswer(question, Number(answerText))) {
      if (quizIndex + 1 >= quiz.length) {
        dismiss();
        return;
      }
      setQuizIndex(quizIndex + 1);
    }
    setAnswerText('');
  }

  if (useMath === null) {
    return <View style={styles.container} />;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Arriba Vagaso</Text>
      {useMath ? (
        <>
          <Text style={styles.subtitle}>
            Pregunta {quizIndex + 1} de {quiz.length}
          </Text>
          <Text style={styles.question}>
            {quiz[quizIndex].a} {quiz[quizIndex].op} {quiz[quizIndex].b} = ?
          </Text>
          <TextInput
            style={styles.input}
            keyboardType="numeric"
            value={answerText}
            onChangeText={setAnswerText}
            autoFocus
          />
          <Button title="Responder" onPress={submitAnswer} />
        </>
      ) : (
        <>
          <Text style={styles.subtitle}>Pasos dados</Text>
          <Text style={styles.question}>
            {steps} / {stepGoal}
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0b1024',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {color: '#fff', fontSize: 32, fontWeight: 'bold', marginBottom: 24},
  subtitle: {color: '#c9c9e0', fontSize: 16, marginBottom: 8},
  question: {color: '#fff', fontSize: 48, fontWeight: 'bold', marginBottom: 24},
  input: {
    backgroundColor: '#1c2140',
    color: '#fff',
    fontSize: 24,
    padding: 12,
    borderRadius: 8,
    width: 160,
    textAlign: 'center',
    marginBottom: 16,
  },
});
```

- [ ] **Step 2: Register the notifee foreground service in `index.js`**

`asForegroundService: true` (set on the trigger notification in Task 6) requires a registered handler, or notifee has nothing to run as the service body. The service's only job is to stay alive — `RingingScreen` (via `App.tsx`) owns the actual ringing/dismiss logic — so it just waits on a promise that `App.tsx` resolves when the alarm is dismissed:

```javascript
// index.js — add above the existing AppRegistry.registerComponent call
import notifee, {EventType} from '@notifee/react-native';

global.__vagasoResolveForegroundService = null;

notifee.registerForegroundService(
  () =>
    new Promise(resolve => {
      global.__vagasoResolveForegroundService = resolve;
    }),
);
```

- [ ] **Step 3: Wire alarm-fire lookup, boot-resume, and dismissal into `App.tsx`**

When the alarm's full-screen notification fires, notifee launches `MainActivity` — this effect is what turns that into an actual `RingingScreen` mount by looking the alarm up in the store, writing the native ringing-state (so `BootReceiver`, Task 8, can find it later if the phone is powered off), and rendering the ringing UI:

```typescript
import React, {useEffect, useState} from 'react';
import notifee, {EventType} from '@notifee/react-native';
import * as RingingState from './src/native/RingingState';
import * as StepCounter from './src/native/StepCounter';
import {loadAlarms} from './src/storage/alarmStore';
import {parseNotificationId, rescheduleNextWeek} from './src/alarms/scheduler';
import RingingScreen from './src/screens/RingingScreen';
import AlarmListScreen from './src/screens/AlarmListScreen';

async function beginRinging(
  notificationId: string,
  setRinging: (s: RingingState.RingingStateData) => void,
) {
  const parsed = parseNotificationId(notificationId);
  if (!parsed) return;
  const {alarmId, day} = parsed;
  const alarms = await loadAlarms();
  const alarm = alarms.find(a => a.id === alarmId);
  if (!alarm) return;
  // Keep this day's weekly cycle going — this specific trigger was one-shot
  // (see Task 6's note on why notifee's own WEEKLY repeat isn't used).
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

export default function App() {
  const [ringing, setRinging] = useState<RingingState.RingingStateData | null>(null);

  useEffect(() => {
    // Cold start via reboot (Task 8) or an already-fired alarm: trust persisted state first.
    RingingState.getState().then(existing => {
      if (existing) {
        setRinging(existing);
        return;
      }
      // Cold start via tapping/launch from the alarm notification itself.
      notifee.getInitialNotification().then(initial => {
        const notificationId = initial?.notification?.id;
        if (notificationId) {
          beginRinging(notificationId, setRinging);
        }
      });
    });

    // App already open when the alarm fires.
    return notifee.onForegroundEvent(({type, detail}) => {
      if (type === EventType.DELIVERED && detail.notification?.id) {
        beginRinging(detail.notification.id, setRinging);
      }
    });
  }, []);

  function onDismissed() {
    global.__vagasoResolveForegroundService?.();
    global.__vagasoResolveForegroundService = null;
    setRinging(null);
  }

  if (ringing) {
    return (
      <RingingScreen
        alarmId={ringing.alarmId}
        stepGoal={ringing.stepGoal}
        audioUri={ringing.audioUri}
        onDismissed={onDismissed}
      />
    );
  }

  return <AlarmListScreen />;
}
```

Note: `AlarmListScreen` doesn't exist until Task 10 — for this task, stub it with a one-line placeholder component (`function AlarmListScreen() { return null; }`) in the same file so `App.tsx` compiles; Task 10 replaces the stub with the real import.

> **Critical addition found during manual device testing:** the `useEffect(..., [])` above only runs once, on the very first mount. When `MainActivity` is still alive in memory and Android delivers a new alarm via `onNewIntent` (rather than a fresh `onCreate`), nothing tells the already-running React tree to re-check `AlarmScheduler.getLaunchAlarm()` — the app woke the screen (confirmed via `wakeUpIfAlarmLaunch()`, Task 6) but kept showing whatever it was already displaying instead of `RingingScreen`. Fix: add an `AppState` listener that re-runs the check whenever the app transitions to `'active'` (which reliably fires on every resume, cold or warm), and add a native `clearLaunchAlarm()` so a consumed launch intent's extras don't get re-read and re-trigger ringing on the *next* `'active'` transition after a normal dismiss:

```typescript
// AlarmSchedulerModule.kt — add alongside getLaunchAlarm()
@ReactMethod
fun clearLaunchAlarm(promise: Promise) {
    reactApplicationContext.currentActivity?.intent?.let {
        it.removeExtra("alarmId")
        it.removeExtra("day")
    }
    promise.resolve(null)
}
```

```typescript
// src/native/AlarmScheduler.ts — add
export function clearLaunchAlarm(): Promise<void> {
  return Native.clearLaunchAlarm();
}
```

```typescript
// App.tsx — replace the single mount-only useEffect with:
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
  RingingState.getState().then(existing => {
    if (existing) {
      setRinging(existing);
      return;
    }
    AlarmScheduler.getLaunchAlarm().then(launch => {
      if (launch) {
        beginRinging(launch.alarmId, launch.day as Weekday, setRinging);
      }
    });
  });
}, [checkTrigger]);
```

And `beginRinging` calls `await AlarmScheduler.clearLaunchAlarm();` as its first line, before doing anything else, so the consumed launch can't be re-read.

- [ ] **Step 4: Manually verify on the real device**

Schedule a real alarm (per Task 6's manual check) and let it fire: confirm the full-screen `RingingScreen` opens automatically from a killed-app state, `RingingState.getState()` reflects it while ringing, and reaching the goal or finishing the quiz dismisses it and clears the state (`RingingState.getState()` returns `null` afterward). Then repeat the Task 8 reboot test end-to-end: let an alarm fire, power off the phone before finishing it, power back on, and confirm the app relaunches straight into `RingingScreen` with the same alarm.

- [ ] **Step 5: Commit**

```bash
git add src/screens/RingingScreen.tsx App.tsx index.js
git commit -m "Add ringing screen with step and math-fallback dismissal"
```

---

### Task 10: Alarm list screen (reference-design UI)

**Files:**
- Create: `src/screens/AlarmListScreen.tsx`
- Modify: `App.tsx` (replace the Task 9 stub with the real import)
- Test: `src/screens/AlarmListScreen.test.tsx` (render test) + manual visual check against `design/reference-ui.jpg`

**Interfaces:**
- Consumes: `loadAlarms`, `saveAlarm` (Task 2), `scheduleAlarm`/`cancelAlarm` (Task 6).
- Produces: `AlarmListScreen` component (no props — top-level screen), navigates to `AlarmFormScreen` (Task 11) on "+" press or row press.

- [ ] **Step 1: Write a render test**

```typescript
// src/screens/AlarmListScreen.test.tsx
import React from 'react';
import {render, waitFor} from '@testing-library/react-native';
import AlarmListScreen from './AlarmListScreen';
import * as store from '../storage/alarmStore';

jest.mock('../storage/alarmStore');
jest.mock('../alarms/scheduler');

test('renders each stored alarm time', async () => {
  (store.loadAlarms as jest.Mock).mockResolvedValue([
    {id: '1', time: '07:00', days: ['mon'], enabled: true, audioUri: '', stepGoal: 50},
  ]);
  const {findByText} = render(<AlarmListScreen />);
  await waitFor(() => expect(findByText('07:00')).toBeTruthy());
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest src/screens/AlarmListScreen.test.tsx`
Expected: FAIL — module doesn't exist.

- [ ] **Step 3: Write `src/screens/AlarmListScreen.tsx`**

Dynamic day/night theme (per the reference screenshot: dark blue/purple at night, warm cream/green in the morning) based on current hour; toggle switch per alarm calls `saveAlarm`+`scheduleAlarm`/`cancelAlarm`.

```typescript
import React, {useCallback, useEffect, useState} from 'react';
import {View, Text, StyleSheet, FlatList, Switch, TouchableOpacity} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import type {Alarm} from '../types/Alarm';
import {loadAlarms, saveAlarm} from '../storage/alarmStore';
import {scheduleAlarm, cancelAlarm} from '../alarms/scheduler';

function isNightTime(): boolean {
  const hour = new Date().getHours();
  return hour < 6 || hour >= 20;
}

export default function AlarmListScreen({navigation}: any) {
  const [alarms, setAlarms] = useState<Alarm[]>([]);
  const night = isNightTime();

  const refresh = useCallback(() => {
    loadAlarms().then(setAlarms);
  }, []);

  useFocusEffect(refresh);

  async function toggle(alarm: Alarm) {
    const updated = {...alarm, enabled: !alarm.enabled};
    await saveAlarm(updated);
    if (updated.enabled) {
      await scheduleAlarm(updated);
    } else {
      await cancelAlarm(updated.id);
    }
    refresh();
  }

  const theme = night
    ? {bg: '#0b1024', card: '#1c2140', text: '#ffffff', accent: '#7c6ff0'}
    : {bg: '#fdf3df', card: '#ffffff', text: '#1a3a1a', accent: '#2e8b57'};

  return (
    <View style={[styles.container, {backgroundColor: theme.bg}]}>
      <View style={styles.header}>
        <Text style={[styles.title, {color: theme.text}]}>Alarma</Text>
        <TouchableOpacity onPress={() => navigation.navigate('AlarmForm')}>
          <Text style={[styles.add, {color: theme.accent}]}>+</Text>
        </TouchableOpacity>
      </View>
      <FlatList
        data={alarms}
        keyExtractor={a => a.id}
        renderItem={({item}) => (
          <TouchableOpacity
            style={[styles.row, {backgroundColor: theme.card}]}
            onPress={() => navigation.navigate('AlarmForm', {alarmId: item.id})}>
            <View>
              <Text style={[styles.time, {color: theme.text}]}>{item.time}</Text>
              <Text style={{color: theme.text}}>{item.days.join(', ')}</Text>
            </View>
            <Switch value={item.enabled} onValueChange={() => toggle(item)} />
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, paddingTop: 48, paddingHorizontal: 16},
  header: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  title: {fontSize: 32, fontWeight: 'bold'},
  add: {fontSize: 32, fontWeight: 'bold'},
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    marginTop: 12,
  },
  time: {fontSize: 24, fontWeight: '600'},
});
```

- [ ] **Step 4: Install navigation dependency**

```bash
npm install @react-navigation/native @react-navigation/native-stack react-native-screens react-native-safe-area-context
```

- [ ] **Step 5: Wrap `App.tsx` in a `NavigationContainer` + stack, replacing the Task 9 stub**

```typescript
import {NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import AlarmListScreen from './src/screens/AlarmListScreen';
import AlarmFormScreen from './src/screens/AlarmFormScreen'; // added in Task 11

const Stack = createNativeStackNavigator();

// inside the non-ringing branch of App():
return (
  <NavigationContainer>
    <Stack.Navigator screenOptions={{headerShown: false}}>
      <Stack.Screen name="AlarmList" component={AlarmListScreen} />
      <Stack.Screen name="AlarmForm" component={AlarmFormScreen} />
    </Stack.Navigator>
  </NavigationContainer>
);
```

(`AlarmFormScreen` is created in Task 11 — until then, stub it the same way `AlarmListScreen` was stubbed in Task 9.)

- [ ] **Step 6: Run test to verify it passes**

Run: `npx jest src/screens/AlarmListScreen.test.tsx`
Expected: PASS

- [ ] **Step 7: Generate the app launcher icon from `design/logo.jpg`**

```bash
npm install --save-dev @bam.tech/react-native-make
npx react-native set-icon --path design/logo.jpg
```

If that CLI can't process the source image directly (it expects a square PNG), crop/export a square PNG from `design/logo.jpg` first (e.g. via any image tool) to `design/logo-icon.png`, then run the command against that file instead.

- [ ] **Step 8: Manually verify against the reference design**

Run on device, compare against `design/reference-ui.jpg` — dynamic theme switch, alarm rows with time/days/switch — and confirm the home-screen launcher icon matches `design/logo.jpg`.

- [ ] **Step 9: Commit**

```bash
git add src/screens/AlarmListScreen.tsx src/screens/AlarmListScreen.test.tsx App.tsx package.json package-lock.json android/app/src/main/res
git commit -m "Add alarm list screen with day/night theme and app icon"
```

---

### Task 11: Alarm create/edit form screen

**Files:**
- Create: `src/screens/AlarmFormScreen.tsx`
- Modify: `App.tsx` (replace the Task 10 stub with the real import)
- Test: `src/screens/AlarmFormScreen.test.tsx`

**Interfaces:**
- Consumes: `saveAlarm`, `deleteAlarm`, `ConflictError` (Task 2), `scheduleAlarm`, `cancelAlarm` (Task 6), `@react-native-documents/picker` for mp3 selection (`react-native-document-picker` is deprecated upstream — this is its maintained successor, installed in Task 1).
- Produces: `AlarmFormScreen` component, reads `route.params.alarmId` (optional) to distinguish create vs edit.

- [ ] **Step 1: Write the failing test**

```typescript
// src/screens/AlarmFormScreen.test.tsx
import React from 'react';
import {render, fireEvent, waitFor} from '@testing-library/react-native';
import AlarmFormScreen from './AlarmFormScreen';
import * as store from '../storage/alarmStore';

jest.mock('../storage/alarmStore');
jest.mock('../alarms/scheduler');

test('rejects saving a conflicting alarm with an on-screen message', async () => {
  (store.saveAlarm as jest.Mock).mockRejectedValue(new store.ConflictError());
  const navigation = {goBack: jest.fn(), navigate: jest.fn()};
  const {getByText, findByText} = render(
    <AlarmFormScreen navigation={navigation} route={{params: {}}} />,
  );
  fireEvent.press(getByText('Guardar'));
  await waitFor(() =>
    expect(
      findByText('Ya existe una alarma activa a esa hora en un día que se superpone'),
    ).toBeTruthy(),
  );
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest src/screens/AlarmFormScreen.test.tsx`
Expected: FAIL — module doesn't exist.

- [ ] **Step 3: Write `src/screens/AlarmFormScreen.tsx`**

```typescript
import React, {useState} from 'react';
import {View, Text, StyleSheet, TextInput, Switch, Button, Alert} from 'react-native';
import {pick, types} from '@react-native-documents/picker';
import {v4 as uuidv4} from 'uuid';
import type {Alarm, Weekday} from '../types/Alarm';
import {saveAlarm, deleteAlarm, ConflictError} from '../storage/alarmStore';
import {scheduleAlarm, cancelAlarm} from '../alarms/scheduler';

const ALL_DAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export default function AlarmFormScreen({navigation, route}: any) {
  const existing: Alarm | undefined = route.params?.alarm;
  const [time, setTime] = useState(existing?.time ?? '07:00');
  const [days, setDays] = useState<Weekday[]>(existing?.days ?? []);
  const [enabled, setEnabled] = useState(existing?.enabled ?? true);
  const [audioUri, setAudioUri] = useState(existing?.audioUri ?? '');
  const [stepGoal, setStepGoal] = useState(String(existing?.stepGoal ?? 50));
  const [error, setError] = useState<string | null>(null);

  function toggleDay(day: Weekday) {
    setDays(prev => (prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day]));
  }

  async function pickAudio() {
    try {
      const [result] = await pick({type: [types.audio]});
      setAudioUri(result.uri);
    } catch {
      // user cancelled picker — no-op
    }
  }

  async function onSave() {
    setError(null);
    const alarm: Alarm = {
      id: existing?.id ?? uuidv4(),
      time,
      days,
      enabled,
      audioUri,
      stepGoal: Number(stepGoal),
    };
    try {
      await saveAlarm(alarm);
      if (enabled) {
        await scheduleAlarm(alarm);
      } else {
        await cancelAlarm(alarm.id);
      }
      navigation.goBack();
    } catch (e) {
      if (e instanceof ConflictError) {
        setError('Ya existe una alarma activa a esa hora en un día que se superpone');
      } else {
        throw e;
      }
    }
  }

  async function onDelete() {
    if (!existing) return;
    await deleteAlarm(existing.id);
    await cancelAlarm(existing.id);
    navigation.goBack();
  }

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Hora (HH:mm)</Text>
      <TextInput style={styles.input} value={time} onChangeText={setTime} />

      <Text style={styles.label}>Días</Text>
      <View style={styles.daysRow}>
        {ALL_DAYS.map(day => (
          <Text
            key={day}
            onPress={() => toggleDay(day)}
            style={[styles.day, days.includes(day) && styles.daySelected]}>
            {day}
          </Text>
        ))}
      </View>

      <Text style={styles.label}>Meta de pasos</Text>
      <TextInput
        style={styles.input}
        keyboardType="numeric"
        value={stepGoal}
        onChangeText={setStepGoal}
      />

      <Button title="Elegir mp3" onPress={pickAudio} />
      {audioUri ? <Text>{audioUri}</Text> : null}

      <View style={styles.switchRow}>
        <Text style={styles.label}>Encendida</Text>
        <Switch value={enabled} onValueChange={setEnabled} />
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Button title="Guardar" onPress={onSave} />
      {existing ? <Button title="Eliminar" color="red" onPress={onDelete} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, padding: 16, paddingTop: 48},
  label: {fontSize: 16, fontWeight: '600', marginTop: 16},
  input: {borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 8, marginTop: 4},
  daysRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8},
  day: {padding: 8, borderWidth: 1, borderColor: '#ccc', borderRadius: 8},
  daySelected: {backgroundColor: '#7c6ff0', color: '#fff'},
  switchRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16},
  error: {color: 'red', marginTop: 12},
});
```

- [ ] **Step 4: Install the `uuid` dependency, plus the crypto polyfill it needs on Hermes**

```bash
npm install uuid react-native-get-random-values
npm install --save-dev @types/uuid
```

`uuid`'s `v4()` calls `crypto.getRandomValues()`, which Hermes doesn't provide out of the box — without the polyfill, saving a new alarm throws `ReferenceError: Property 'crypto' doesn't exist` (confirmed on-device). Add the polyfill as the very first import in `index.js`, before anything else:

```javascript
// index.js
import 'react-native-get-random-values';
import { AppRegistry } from 'react-native';
// ...rest of the file unchanged
```

- [ ] **Step 5: Replace the `App.tsx` stub with the real import**

```typescript
import AlarmFormScreen from './src/screens/AlarmFormScreen';
```

(remove the placeholder function added in Task 10)

- [ ] **Step 6: Run test to verify it passes**

Run: `npx jest src/screens/AlarmFormScreen.test.tsx`
Expected: PASS

- [ ] **Step 7: Manually verify on the real device**

Create an alarm, confirm it appears on `AlarmListScreen`; try creating a second alarm at the same time/day and confirm the conflict message appears; pick an mp3 from the device and confirm the ringing screen (Task 9) plays it when the alarm fires.

- [ ] **Step 8: Commit**

```bash
git add src/screens/AlarmFormScreen.tsx src/screens/AlarmFormScreen.test.tsx App.tsx package.json package-lock.json
git commit -m "Add alarm create/edit form screen"
```

---

### Task 12: First-launch onboarding (permissions + device admin walkthrough)

**Files:**
- Create: `src/screens/OnboardingScreen.tsx`
- Modify: `App.tsx` (show onboarding before the alarm list on first launch)
- Test: manual, on real device (permission dialogs can't be driven by Jest)

**Interfaces:**
- Consumes: `PermissionsAndroid` (RN core), `ensureExactAlarmPermission` (Task 6), `DeviceAdmin.requestActivation` (Task 7), AsyncStorage flag `onboarding_complete`.
- Produces: `OnboardingScreen` component with prop `{onComplete: () => void}`.

- [ ] **Step 1: Write `src/screens/OnboardingScreen.tsx`**

```typescript
import React, {useState} from 'react';
import {View, Text, Button, StyleSheet, PermissionsAndroid, Platform} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {ensureExactAlarmPermission} from '../alarms/scheduler';
import * as DeviceAdmin from '../native/DeviceAdmin';

const STEPS = [
  'activity_recognition',
  'notifications',
  'exact_alarm',
  'device_admin',
] as const;

export default function OnboardingScreen({onComplete}: {onComplete: () => void}) {
  const [stepIndex, setStepIndex] = useState(0);
  const step = STEPS[stepIndex];

  async function runStep() {
    if (step === 'activity_recognition' && Platform.OS === 'android') {
      await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION,
      );
    } else if (step === 'notifications' && Platform.OS === 'android') {
      await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      );
    } else if (step === 'exact_alarm') {
      await ensureExactAlarmPermission();
    } else if (step === 'device_admin') {
      await DeviceAdmin.requestActivation();
    }

    if (stepIndex + 1 >= STEPS.length) {
      await AsyncStorage.setItem('onboarding_complete', 'true');
      onComplete();
    } else {
      setStepIndex(stepIndex + 1);
    }
  }

  const copy: Record<(typeof STEPS)[number], string> = {
    activity_recognition: 'Necesitamos acceso al contador de pasos para apagar la alarma caminando.',
    notifications: 'Necesitamos permiso de notificaciones para mostrar la alarma.',
    exact_alarm: 'Necesitamos permiso para programar alarmas exactas.',
    device_admin:
      'Por último, activá el administrador de dispositivo para que la app no se pueda desinstalar mientras suena la alarma.',
  };

  return (
    <View style={styles.container}>
      <Text style={styles.text}>{copy[step]}</Text>
      <Button title="Continuar" onPress={runStep} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, justifyContent: 'center', padding: 24},
  text: {fontSize: 18, marginBottom: 24, textAlign: 'center'},
});
```

- [ ] **Step 2: Add the `ACTIVITY_RECOGNITION` and `POST_NOTIFICATIONS` runtime-permission gate in `App.tsx`**

```typescript
import AsyncStorage from '@react-native-async-storage/async-storage';
import OnboardingScreen from './src/screens/OnboardingScreen';

// inside App():
const [onboarded, setOnboarded] = useState<boolean | null>(null);

useEffect(() => {
  AsyncStorage.getItem('onboarding_complete').then(v => setOnboarded(v === 'true'));
}, []);

if (onboarded === null) {
  return null;
}
if (!onboarded) {
  return <OnboardingScreen onComplete={() => setOnboarded(true)} />;
}
// ...existing ringing / navigation branches follow
```

- [ ] **Step 3: Manually verify on the real device**

Uninstall and reinstall the debug build (clears AsyncStorage), confirm the onboarding walkthrough appears before the alarm list, walks through all four permission prompts in order, and doesn't reappear on subsequent launches.

- [ ] **Step 4: Commit**

```bash
git add src/screens/OnboardingScreen.tsx App.tsx
git commit -m "Add first-launch permissions onboarding flow"
```

---

### Task 13: End-to-end device verification pass

**Files:** none (verification only)

**Interfaces:** none — this task exercises the full app built across Tasks 1–12.

- [ ] **Step 1: Build a debug APK and install it on the user's phone**

```bash
cd ArribaVagaso
npx react-native run-android --variant=debug
```

- [ ] **Step 2: Walk the full manual checklist with the user, one item at a time, over Telegram**

- Fresh install → onboarding requests all 4 permissions in order, ends on the alarm list.
- Create two alarms at the same time on an overlapping day → second save is rejected with the conflict message.
- Create a real alarm 2–3 minutes out with a chosen mp3 and a low step goal (e.g. 10) → phone locked, alarm fires full-screen over the lock screen, mp3 loops, live step count shown.
- Walk in place until the step goal is met → alarm stops on its own, no dismiss button was ever shown.
- Repeat, but power the phone off before the goal is met → on power-on, the alarm resumes ringing automatically without the user opening the app.
- Attempt to uninstall from Settings while device-admin is active → Android blocks it until device-admin is deactivated first.
- On a device/emulator without a step sensor (or by temporarily forcing `isAvailable()` to return `false` for this check) → ringing screen shows the 10-question math quiz instead, and finishing it dismisses the alarm.

- [ ] **Step 3: Record and fix any issues found, per item, before moving to the next item**

Per [[feedback_git_hold_until_tested]] and [[feedback_fast_iteration_mode]]: don't push/share any of this work until the user has run through this checklist on their device and confirmed it; keep each fix small and let them re-test immediately rather than batching fixes.

- [ ] **Step 4: Final commit once the full checklist passes**

```bash
git add -A
git commit -m "Complete end-to-end verification pass on real device"
```
