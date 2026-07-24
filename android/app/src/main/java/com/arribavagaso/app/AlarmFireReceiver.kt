package com.arribavagaso.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class AlarmFireReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val alarmId = intent.getStringExtra("alarmId") ?: return
        val day = intent.getStringExtra("day") ?: return

        val launchIntent = Intent(context, MainActivity::class.java)
        launchIntent.addFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP,
        )
        launchIntent.putExtra("alarmId", alarmId)
        launchIntent.putExtra("day", day)
        context.startActivity(launchIntent)
    }
}
