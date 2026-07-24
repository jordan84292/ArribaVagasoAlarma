package com.arribavagaso.app

import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import com.facebook.react.bridge.*

class PowerModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "PowerUtil"

    private fun powerManager(): PowerManager =
        reactApplicationContext.getSystemService(android.content.Context.POWER_SERVICE) as PowerManager

    @ReactMethod
    fun isIgnoringBatteryOptimizations(promise: Promise) {
        val ignoring =
            powerManager().isIgnoringBatteryOptimizations(reactApplicationContext.packageName)
        promise.resolve(ignoring)
    }

    // Opens the system dialog to whitelist this app from battery
    // optimization directly (no Settings-screen hunting needed) — same
    // permission class as SCHEDULE_EXACT_ALARM, granted via a one-tap
    // system dialog rather than a runtime permission prompt.
    @ReactMethod
    fun requestIgnoreBatteryOptimizations(promise: Promise) {
        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
        intent.data = Uri.parse("package:" + reactApplicationContext.packageName)
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        reactApplicationContext.startActivity(intent)
        promise.resolve(null)
    }
}
