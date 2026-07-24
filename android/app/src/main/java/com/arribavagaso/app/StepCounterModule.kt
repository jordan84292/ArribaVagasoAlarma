package com.arribavagaso.app

import android.hardware.Sensor
import android.hardware.SensorManager
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule

// Kept for isAvailable() (used to decide the math-quiz vs step-goal
// fallback) and as a standalone JS-facing counter. While an alarm is
// actually ringing, RingingService runs its own StepDetector instance
// instead — see that class for why detection needed to move off the
// Activity/JS lifecycle entirely.
class StepCounterModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    private val sensorManager =
        reactContext.getSystemService(android.content.Context.SENSOR_SERVICE) as SensorManager
    private var detector: StepDetector? = null

    override fun getName() = "StepCounter"

    private fun accelerometer(): Sensor? = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)

    @ReactMethod
    fun isAvailable(promise: Promise) {
        promise.resolve(accelerometer() != null)
    }

    @ReactMethod
    fun startCounting(promise: Promise) {
        val sensor = accelerometer()
        if (sensor == null) {
            promise.reject("NO_SENSOR", "Device has no accelerometer")
            return
        }
        val newDetector = StepDetector { steps ->
            val params = Arguments.createMap()
            params.putInt("steps", steps)
            reactApplicationContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("StepCounter:update", params)
        }
        detector = newDetector
        sensorManager.registerListener(newDetector, sensor, SensorManager.SENSOR_DELAY_GAME)
        promise.resolve(null)
    }

    @ReactMethod
    fun stopCounting(promise: Promise) {
        detector?.let { sensorManager.unregisterListener(it) }
        detector = null
        promise.resolve(null)
    }
}
