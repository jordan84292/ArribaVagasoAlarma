package com.arribavagaso.app

import com.facebook.react.bridge.*

// Standard Android screen pinning (Activity.startLockTask() without a
// device-owner/setLockTaskPackages grant). This hides Home/Recents and the
// notification shade while ringing, without needing MDM enrollment. The user
// can still always escape via the OS's own long-press-back+recents (or
// swipe-up-hold on gesture nav) unpin gesture — that's a deliberate Android
// safety valve, not a gap in this feature — so a stuck/crashed ringing
// screen can never truly lock someone out of their phone.
class LockTaskModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "LockTask"

    @ReactMethod
    fun start(promise: Promise) {
        val activity = reactApplicationContext.currentActivity
        if (activity == null) {
            promise.resolve(null)
            return
        }
        activity.runOnUiThread {
            try {
                activity.startLockTask()
            } catch (e: Exception) {
                // Best-effort: some OEM skins / multi-window states reject
                // it, but the alarm itself must never fail because of this.
            }
        }
        promise.resolve(null)
    }

    @ReactMethod
    fun stop(promise: Promise) {
        val activity = reactApplicationContext.currentActivity
        if (activity == null) {
            promise.resolve(null)
            return
        }
        activity.runOnUiThread {
            try {
                activity.stopLockTask()
            } catch (e: Exception) {
                // Not pinned (already stopped, or start() never took) — fine.
            }
        }
        promise.resolve(null)
    }
}
