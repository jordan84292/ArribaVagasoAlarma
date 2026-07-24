package com.arribavagaso.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

const val FIRE_LOG_PREFS = "vagaso_fire_log"
const val FIRE_LOG_KEY = "last"

class AlarmFireReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val alarmId = intent.getStringExtra("alarmId") ?: return
        val day = intent.getStringExtra("day") ?: return

        // Minimal diagnostic trail: if an alarm is ever reported as silent
        // again, this tells us whether AlarmManager actually fired it at
        // all (this write happens) versus something failing afterwards
        // (this write is present but the ring never showed/sounded).
        context.getSharedPreferences(FIRE_LOG_PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(FIRE_LOG_KEY, "$alarmId|$day|${System.currentTimeMillis()}")
            .apply()

        val launchIntent = Intent(context, MainActivity::class.java)
        launchIntent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP,
        )
        launchIntent.putExtra("alarmId", alarmId)
        launchIntent.putExtra("day", day)
        context.startActivity(launchIntent)
    }
}
