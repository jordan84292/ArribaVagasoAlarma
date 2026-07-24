package com.arribavagaso.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.hardware.Sensor
import android.hardware.SensorManager
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import com.facebook.react.ReactApplication
import com.facebook.react.bridge.Arguments
import com.facebook.react.modules.core.DeviceEventManagerModule

// Owns the alarm sound + step counting natively for the whole time an alarm
// is ringing, instead of RingingScreen's React component holding them —
// a plain Activity/JS-owned Sound+sensor pair dies the moment Android kills
// the process (which it *will* do: swiping the app out of Recents kills a
// task's process by default unless something holds it up). A foreground
// service is explicitly exempted from that — Android keeps a foreground
// service's process alive across task removal — so this is what actually
// makes "closing the app doesn't stop the alarm" true. It also lets
// BootReceiver resume ringing after a reboot without needing MainActivity
// or JS to run at all.
class RingingService : Service() {

    private var mediaPlayer: MediaPlayer? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var sensorManager: SensorManager? = null
    private var stepDetector: StepDetector? = null
    private var stepGoal: Int = 0

    val currentSteps: Int
        get() = stepDetector?.stepsSinceStart ?: 0

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        runningInstance = this
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopRinging()
            return START_NOT_STICKY
        }

        // Already running — a re-delivered/duplicate start shouldn't reset
        // progress or double-register the sensor listener.
        if (mediaPlayer != null) return START_STICKY

        // START_STICKY can redeliver this with a null intent (system-killed
        // and restarted) — fall back to the same persisted state BootReceiver
        // uses so ringing resumes with the right goal/sound either way.
        val audioUri: String
        val goal: Int
        if (intent != null && intent.hasExtra("stepGoal")) {
            audioUri = intent.getStringExtra("audioUri") ?: ""
            goal = intent.getIntExtra("stepGoal", 0)
        } else {
            val persisted = readPersistedRingingState(this)
            if (persisted == null) {
                stopSelf()
                return START_NOT_STICKY
            }
            audioUri = persisted.second
            goal = persisted.first
        }
        stepGoal = goal

        createNotificationChannel()
        startForeground(NOTIFICATION_ID, buildNotification())
        acquireWakeLock()
        startSound(audioUri)
        startStepDetection()

        return START_STICKY
    }

    private fun acquireWakeLock() {
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        val lock = pm.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "ArribaVagaso:RingingWakeLock",
        )
        // Capped, not indefinite — a safety net against a wake lock leak if
        // something goes wrong, not meant to ever actually be hit (no real
        // step goal should take this long).
        lock.acquire(30 * 60 * 1000L)
        wakeLock = lock
    }

    private fun startSound(audioUri: String) {
        val player = MediaPlayer()
        try {
            if (audioUri.isNotEmpty()) {
                player.setDataSource(audioUri)
            } else {
                val afd = resources.openRawResourceFd(R.raw.default_alarm)
                player.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
                afd.close()
            }
            player.setAudioStreamType(AudioManager.STREAM_ALARM)
            player.isLooping = true
            player.prepare()
            player.start()
            mediaPlayer = player
        } catch (e: Exception) {
            // Sound failed to load (bad/missing file) — ringing continues
            // silently rather than not ringing (and not counting) at all;
            // the step-goal/dismiss logic below is independent of this.
        }
    }

    private fun startStepDetection() {
        val sm = getSystemService(Context.SENSOR_SERVICE) as SensorManager
        sensorManager = sm
        val sensor = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) ?: return
        val detector = StepDetector { steps ->
            emitStepUpdate(steps)
            if (stepGoal > 0 && steps >= stepGoal) {
                stopRinging()
            }
        }
        stepDetector = detector
        sm.registerListener(detector, sensor, SensorManager.SENSOR_DELAY_GAME)
    }

    private fun emitStepUpdate(steps: Int) {
        val context =
            (application as? ReactApplication)?.reactHost?.currentReactContext ?: return
        val params = Arguments.createMap()
        params.putInt("steps", steps)
        context
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("StepCounter:update", params)
    }

    private fun emitDismissed() {
        val context =
            (application as? ReactApplication)?.reactHost?.currentReactContext ?: return
        context
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("RingingService:dismissed", null)
    }

    // Also called from stopRinging(), and reachable from JS (via
    // RingingServiceModule.stop()) for the math-quiz fallback path, where
    // there's no sensor for this service to judge completion by itself.
    private fun stopRinging() {
        mediaPlayer?.let {
            try {
                it.stop()
            } catch (e: Exception) {
                // Already stopped/released — fine, we're tearing down anyway.
            }
            it.release()
        }
        mediaPlayer = null

        stepDetector?.let { sensorManager?.unregisterListener(it) }
        stepDetector = null

        wakeLock?.let { if (it.isHeld) it.release() }
        wakeLock = null

        clearPersistedRingingState(this)
        emitDismissed()

        // Deprecated boolean overload used on purpose — the int
        // (STOP_FOREGROUND_REMOVE) overload needs API 33, minSdk here is 24.
        @Suppress("DEPRECATION")
        stopForeground(true)
        stopSelf()
    }

    override fun onDestroy() {
        // Defensive: covers the service being torn down by something other
        // than stopRinging() (e.g. the system reclaiming it) without leaking
        // the wake lock or leaving the sensor registered.
        mediaPlayer?.release()
        stepDetector?.let { sensorManager?.unregisterListener(it) }
        wakeLock?.let { if (it.isHeld) it.release() }
        if (runningInstance == this) runningInstance = null
        super.onDestroy()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Alarma sonando",
            NotificationManager.IMPORTANCE_LOW,
        )
        manager.createNotificationChannel(channel)
    }

    private fun buildNotification(): Notification {
        val openAppIntent = Intent(this, MainActivity::class.java)
        openAppIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val pendingIntent = PendingIntent.getActivity(
            this,
            0,
            openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        // Notification.Builder(Context, String) needs API 26 — minSdk here
        // is 24, so the channel-less constructor is used below API 26 (the
        // channel itself is simply unused/ignored pre-O).
        val builder =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Notification.Builder(this, CHANNEL_ID)
            } else {
                @Suppress("DEPRECATION")
                Notification.Builder(this)
            }
        return builder
            .setContentTitle("Arriba Vagaso está sonando")
            .setContentText("Caminá o abrí la app para cumplir la meta")
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .build()
    }

    companion object {
        const val ACTION_STOP = "com.arribavagaso.app.STOP_RINGING"
        private const val CHANNEL_ID = "ringing"
        private const val NOTIFICATION_ID = 1

        // Lets RingingServiceModule answer getCurrentSteps() from whatever
        // instance is actually running, so a screen that (re)mounts after
        // the service has already been counting for a while shows the real
        // count immediately instead of restarting the display at 0.
        var runningInstance: RingingService? = null

        // Native-only readback of the same persisted state RingingStateModule
        // writes — lets both BootReceiver and this service's own
        // system-restart fallback resume ringing without needing JS/AsyncStorage
        // at all. Returns (stepGoal, audioUri) or null if nothing is ringing.
        fun readPersistedRingingState(context: Context): Pair<Int, String>? {
            val prefs = context.getSharedPreferences(RINGING_PREFS, Context.MODE_PRIVATE)
            val raw = prefs.getString(RINGING_KEY, null) ?: return null
            return try {
                val json = org.json.JSONObject(raw)
                Pair(json.getDouble("stepGoal").toInt(), json.getString("audioUri"))
            } catch (e: Exception) {
                null
            }
        }

        fun clearPersistedRingingState(context: Context) {
            context.getSharedPreferences(RINGING_PREFS, Context.MODE_PRIVATE)
                .edit()
                .remove(RINGING_KEY)
                .apply()
        }
    }
}
