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
        // DeviceAdminAdd (the system confirmation screen) refuses to launch
        // with FLAG_ACTIVITY_NEW_TASK — it needs to return a result to a
        // real calling Activity, and rejects new-task launches outright
        // (logged as "Cannot start ADD_DEVICE_ADMIN as a new task"), which
        // showed up as the screen flashing open and immediately closing.
        // Launching from the current Activity (not the application
        // context) needs no such flag.
        val activity = reactApplicationContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "No current activity to launch from")
            return
        }
        val intent = Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
        intent.putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, adminComponent())
        intent.putExtra(
            DevicePolicyManager.EXTRA_ADD_EXPLANATION,
            "Arriba Vagaso necesita este permiso para que no puedas desinstalarla mientras suena la alarma.",
        )
        activity.startActivity(intent)
        promise.resolve(null)
    }
}
