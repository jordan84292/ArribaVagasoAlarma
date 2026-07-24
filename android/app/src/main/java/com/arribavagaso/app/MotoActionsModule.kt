package com.arribavagaso.app

import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import com.facebook.react.bridge.*

// "Linterna rápida" (shake the phone twice to toggle the flashlight) is a
// Motorola/Unisoc gesture implemented by a separate OEM package
// (com.ts.tsgestures), not by Arriba Vagaso — there's no public Android API
// to read or change it. This deep-links straight to its settings screen so
// the user doesn't have to hunt through Moto's own settings app. Confirmed
// present via `adb shell dumpsys package com.ts.tsgestures` on a Moto E14;
// other OEMs/models won't have this component at all, hence the catch.
class MotoActionsModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "MotoActions"

    @ReactMethod
    fun openChopChopSettings(promise: Promise) {
        try {
            val intent = Intent("chopchop.intent.main")
            intent.component =
                ComponentName("com.ts.tsgestures", "com.ts.tsgestures.ui.chopchop.ChopchopActivity")
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            reactApplicationContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: ActivityNotFoundException) {
            promise.resolve(false)
        }
    }
}
