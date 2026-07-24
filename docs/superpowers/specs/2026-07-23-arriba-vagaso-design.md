# Arriba Vagaso — Design Spec

Date: 2026-07-23

## Summary

Android alarm app (React Native, bare workflow) that cannot be dismissed until
the user completes a configurable number of physical steps while the alarm is
ringing. The app is deliberately hard to escape: it survives phone reboots,
resists being force-closed, and requires an explicit device-admin deactivation
step before it can be uninstalled.

## Goals

- Alarms that only stop ringing once a per-alarm step goal is met.
- Alarm sound/screen work over the lock screen, at full volume, looping a
  user-chosen mp3.
- Alarm state survives a phone reboot: if the phone is powered off mid-ring
  without the goal met, ringing resumes automatically on boot.
- Uninstalling the app requires first deactivating a device-admin permission
  (extra friction, not a hard block — Android has no true "block uninstall"
  API for a non-enterprise app).
- No backend, no remote database — everything is local to the device.

## Non-goals

- iOS support (Android only, per request).
- Actually preventing the physical power button from turning the phone off —
  not possible for a normal Android app without MDM/root. Compensated for via
  the boot-resume behavior above.
- Cloud sync / multi-device / accounts.

## Architecture

- **React Native bare workflow** (not Expo). Needed because several pieces
  require native Android code and manifest permissions Expo's managed
  workflow doesn't support without ejecting anyway (device admin, boot
  receiver, step-counter sensor, full-screen alarm intent).
- **notifee** handles local notifications, the full-screen alarm intent, and
  the foreground service wrapper for the ringing state.
- **react-native-sound** loops the selected mp3 while an alarm is ringing.
- **AsyncStorage** persists the alarm list as JSON — no SQLite/server, data
  volume is small (a handful of alarms).
- **Custom native Kotlin modules**, kept minimal, for the three things no
  community library covers:
  1. Step sensor bridge (`Sensor.TYPE_STEP_COUNTER` / `TYPE_STEP_DETECTOR`
     via `SensorManager`), exposed to JS as a live step-count stream while an
     alarm is ringing.
  2. `DeviceAdminReceiver` implementation + activation flow, so the app can
     hold device-admin status (blocks direct uninstall from Settings until
     deactivated first).
  3. `BOOT_COMPLETED` broadcast receiver that checks persisted state for an
     alarm that was ringing (goal not yet met) at last shutdown, and
     immediately re-enters the ringing state.

## Data model

Stored locally (AsyncStorage), one JSON array of alarms:

```
Alarm {
  id: string
  time: "HH:mm"
  days: Set<Mon..Sun>       // which weekdays it repeats on
  enabled: boolean          // on/off switch
  audioUri: string          // path to the imported mp3
  stepGoal: number          // steps required to dismiss
}
```

Validation: an alarm cannot be saved if its `time` + any of its `days`
exactly matches an existing **enabled** alarm's `time` + `days` overlap
(same clock time on an overlapping day is rejected).

## Alarm lifecycle

1. **Scheduling** — each enabled alarm is scheduled with Android's exact-alarm
   APIs (`setExactAndAllowWhileIdle`, requires the exact-alarm permission on
   Android 12+) for its next matching day/time, rescheduling itself after it
   fires.
2. **Ringing** — on fire: start a foreground service, show notifee's
   full-screen intent (works over the lock screen), start looping the mp3,
   and start the live step-count stream from the native sensor module. There
   is no cancel/dismiss button in this UI — the only exit is the goal check
   below.
3. **Dismiss condition** — steps counted *since the alarm started ringing*
   are compared against `stepGoal`. The instant the count reaches the goal,
   the service stops, the notification is cancelled, and the audio stops.
   - **Fallback for devices without a step sensor** (rare, but some
     budget/older Android devices lack one): instead of step counting, the
     ringing screen presents 10 arithmetic questions (addition and
     subtraction). Answering all 10 correctly dismisses the alarm the same
     way reaching the step goal would.
4. **Reboot resume** — the boot receiver checks persisted "currently ringing,
   goal not met" state; if set, it immediately restarts step 2 (ringing)
   after boot, so powering off the phone does not let the user skip the
   alarm.

## Permissions & first-launch flow

On first launch, the app walks the user through requesting, in order:
- `ACTIVITY_RECOGNITION` (step sensor access, Android 10+)
- Notifications permission (Android 13+)
- Exact alarm scheduling permission
- Battery-optimization exemption (so the OS doesn't kill the service)
- Device-admin activation (for the uninstall-blocking behavior)

Each alarm's create/edit screen also lets the user pick the mp3 file and the
days it repeats on, matching the reference UI's dynamic day/night theme.

## Testing

No hardware-dependent unit-test suite (sensors, exact alarms, and full-screen
lock-screen behavior can't be meaningfully verified outside a real device).
Instead: build a debug APK, install it on the user's real Android phone, and
iterate directly there — the user tests each build and reports back before
the next change ships, consistent with how testing has worked on other
projects in this workspace.

## Open items deferred to implementation

- Exact list of arithmetic question difficulty/ranges for the no-sensor
  fallback (kept simple: single/double-digit addition and subtraction).
- Visual polish pass to match the reference screenshots exactly (colors,
  icons per alarm, dynamic day/night background) happens during
  implementation, using `ArribaVagaso/design/reference-ui.jpg` and
  `ArribaVagaso/design/logo.jpg` as the source of truth.
