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
