package com.arribavagaso.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED) return

        val prefs = context.getSharedPreferences(RINGING_PREFS, Context.MODE_PRIVATE)
        val hasRingingState = prefs.getString(RINGING_KEY, null) != null
        if (!hasRingingState) return

        val launchIntent = Intent(context, MainActivity::class.java)
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        launchIntent.putExtra("resume_ringing", true)
        context.startActivity(launchIntent)
    }
}
