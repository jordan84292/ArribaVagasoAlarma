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
        day: String,
        stepGoal: Double,
        audioUri: String,
        useMathFallback: Boolean,
        promise: Promise,
    ) {
        val json = JSONObject()
        json.put("alarmId", alarmId)
        json.put("day", day)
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
        // optString guards against reading state written by a previous app
        // version that didn't persist "day" yet — falls back to the
        // once-alarm tag so the safety-net reschedule path in App.tsx skips
        // rescheduling rather than crashing on a missing field.
        map.putString("day", json.optString("day", "once"))
        map.putDouble("stepGoal", json.getDouble("stepGoal"))
        map.putString("audioUri", json.getString("audioUri"))
        map.putBoolean("useMathFallback", json.getBoolean("useMathFallback"))
        promise.resolve(map)
    }
}
