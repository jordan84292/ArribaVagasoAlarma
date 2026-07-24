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

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "ArribaVagasoTmp"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    wakeUpIfAlarmLaunch()
  }

  // launchMode="singleTask" means a relaunch while already running goes
  // through onNewIntent, not onCreate — must set the new intent (so JS reads
  // the alarm extras, not the stale launch one) and re-run the wake logic.
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    wakeUpIfAlarmLaunch()
  }

  private fun wakeUpIfAlarmLaunch() {
    if (intent?.getStringExtra("alarmId") == null) return
    // showWhenLocked/turnScreenOn (AndroidManifest) aren't consistently honored
    // by every OEM power stack — force a physical wake explicitly so the
    // alarm's full-screen launch actually lights up the display.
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
