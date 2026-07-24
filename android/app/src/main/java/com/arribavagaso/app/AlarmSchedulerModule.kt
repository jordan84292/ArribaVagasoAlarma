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
        try {
            alarmManager().setExactAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                timestamp.toLong(),
                pendingIntent(alarmId, day),
            )
            promise.resolve(null)
        } catch (e: SecurityException) {
            // Android 13+ revokes SCHEDULE_EXACT_ALARM by default until the
            // user grants "Alarms & reminders" in Settings — without this
            // catch, that throws all the way up as an unhandled native
            // exception instead of a promise rejection the JS side can act on.
            promise.reject("EXACT_ALARM_NOT_PERMITTED", e)
        }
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

    // The activity's intent extras stick around until a new intent replaces
    // them — without clearing them once consumed, every later AppState
    // 'active' re-check (see App.tsx) would re-read the same alarm and
    // restart ringing right after it was just dismissed.
    @ReactMethod
    fun clearLaunchAlarm(promise: Promise) {
        reactApplicationContext.currentActivity?.intent?.let {
            it.removeExtra("alarmId")
            it.removeExtra("day")
        }
        promise.resolve(null)
    }

    @ReactMethod
    fun getLastFired(promise: Promise) {
        val raw = reactApplicationContext
            .getSharedPreferences(FIRE_LOG_PREFS, android.content.Context.MODE_PRIVATE)
            .getString(FIRE_LOG_KEY, null)
        if (raw == null) {
            promise.resolve(null)
            return
        }
        val parts = raw.split("|")
        if (parts.size != 3) {
            promise.resolve(null)
            return
        }
        val map = Arguments.createMap()
        map.putString("alarmId", parts[0])
        map.putString("day", parts[1])
        map.putDouble("timestamp", parts[2].toDouble())
        promise.resolve(map)
    }
}
