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
