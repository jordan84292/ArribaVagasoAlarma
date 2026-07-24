package com.arribavagaso.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return

        // Android wipes every AlarmManager entry on reboot. Launching
        // MainActivity unconditionally (not just when an alarm was ringing
        // mid-shutdown) runs App.tsx's normal cold-start path, which now
        // re-arms every enabled alarm from AsyncStorage — otherwise a
        // pending alarm silently never fires again after any reboot.
        val launchIntent = Intent(context, MainActivity::class.java)
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(launchIntent)

        // Resuming the ring itself does NOT wait on that Activity/JS launch
        // above — reading RingingState's SharedPreferences directly here
        // and starting RingingService works even before first-unlock or if
        // MainActivity is slow/fails to come up, which is the whole point:
        // sound needs to come back the moment the goal wasn't met before
        // shutdown, not only once the user happens to open the app.
        val persisted = RingingService.readPersistedRingingState(context)
        if (persisted != null) {
            val serviceIntent = Intent(context, RingingService::class.java)
            serviceIntent.putExtra("stepGoal", persisted.first)
            serviceIntent.putExtra("audioUri", persisted.second)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent)
            } else {
                context.startService(serviceIntent)
            }
        }
    }
}
