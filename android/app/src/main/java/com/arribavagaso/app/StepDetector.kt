package com.arribavagaso.app

import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.util.Log
import kotlin.math.sqrt

// Both android.sensor.step_counter and android.sensor.step_detector turned
// out to be gated by OEM sensor-hub firmware that doesn't update in real
// time on at least one test device (Motorola Moto E14 / Spreadtrum HAL):
// `dumpsys sensorservice` showed the counter delivering only its initial
// baseline value and nothing else, even after 20+ real steps — confirmed
// independent of this module. Detecting steps ourselves from the raw
// accelerometer removes that dependency entirely: it's a universal,
// always-present, high-rate sensor with no OEM batching involved, so it
// behaves the same on every device and updates as fast as we sample it.
//
// Shared between StepCounterModule (JS-facing, for potential standalone use)
// and RingingService (the actual counter used while an alarm is ringing —
// see RingingService for why ownership moved there) so the tuning stays in
// exactly one place instead of drifting between two copies.
class StepDetector(private val onStep: (Int) -> Unit) : SensorEventListener {

    var stepsSinceStart = 0
        private set

    // Exponential moving average of |acceleration|, used as a rolling
    // baseline so a "step" is a peak relative to how the phone is currently
    // being held/carried, not a fixed absolute threshold.
    private var smoothedMagnitude = SensorManager.GRAVITY_EARTH.toDouble()
    private var lastStepAtMs = 0L
    private var lastStepIntervalMs = 0L
    private var risingEdge = false

    companion object {
        private const val LOW_PASS_ALPHA = 0.15
        // m/s^2 a sample must exceed the rolling baseline by to count as
        // the peak of a step — tuned to ignore hand jitter/small shakes.
        private const val PEAK_THRESHOLD_MIN = 1.6
        // First attempt at rejecting shakes used 12.0 here and it also
        // rejected genuine footstep-with-arm-swing peaks (confirmed
        // on-device: real walking stopped counting steps entirely). Real
        // steps must always count — this is now high enough to only catch
        // a deliberate, hard, fast shake, not normal walking.
        private const val PEAK_THRESHOLD_MAX = 30.0
        // Real footsteps can't land faster than ~2.5-3Hz; anything quicker
        // is bounce/noise around the same peak (or someone shaking the
        // phone fast instead of walking), not a second step.
        private const val MIN_STEP_INTERVAL_MS = 350L
        // If peaks are further apart than this, there's no established
        // rhythm to compare against yet — treat the next one as a fresh
        // start rather than rejecting it for "inconsistent cadence".
        private const val MAX_RHYTHM_GAP_MS = 2000L
        // Once a rhythm is established, a genuine walking pace only drifts
        // gradually step to step. Kept wide on purpose — natural pace
        // changes (speeding up, slowing near a turn, stairs) vary more than
        // it's worth risking real steps being dropped over.
        private const val MIN_RHYTHM_RATIO = 0.3
        private const val MAX_RHYTHM_RATIO = 3.0
    }

    fun reset() {
        stepsSinceStart = 0
        smoothedMagnitude = SensorManager.GRAVITY_EARTH.toDouble()
        lastStepAtMs = 0L
        lastStepIntervalMs = 0L
        risingEdge = false
    }

    override fun onSensorChanged(event: SensorEvent) {
        val x = event.values[0]
        val y = event.values[1]
        val z = event.values[2]
        val magnitude = sqrt((x * x + y * y + z * z).toDouble())

        smoothedMagnitude += LOW_PASS_ALPHA * (magnitude - smoothedMagnitude)
        val deviation = magnitude - smoothedMagnitude
        val now = System.currentTimeMillis()

        // Edge-triggered on crossing the threshold (not "still above it")
        // so one step peak can't be counted multiple times while the
        // signal stays elevated for a few consecutive samples. The upper
        // bound plus the rhythm check below are what specifically resist
        // "just shake the phone fast" instead of actually walking.
        val isStepShapedPeak = deviation > PEAK_THRESHOLD_MIN && deviation < PEAK_THRESHOLD_MAX
        if (isStepShapedPeak) {
            if (!risingEdge) {
                // Marked consumed as soon as this rising edge is seen, even
                // if the count below ends up rejected — otherwise a peak
                // that fails the rhythm check would keep re-evaluating on
                // every sample for as long as the plateau lasts, and could
                // still end up double-counted later in the same plateau.
                risingEdge = true
                val interval = now - lastStepAtMs
                // Bug: this used to check only `lastStepIntervalMs in
                // 1..MAX_RHYTHM_GAP_MS` — the duration BETWEEN the last two
                // steps, which stays "established" forever once set, since
                // nothing resets it just because time has passed. Pause
                // walking for more than MAX_RHYTHM_GAP_MS (waiting at a
                // doorway, adjusting grip, anything) and the next real step
                // gets judged against a rhythm from before the pause, fails
                // the ratio check, and gets rejected — permanently, since a
                // rejected step can never update lastStepIntervalMs either.
                // Every step after that first pause was rejected forever.
                // The elapsed gap itself (`interval`) has to also be within
                // MAX_RHYTHM_GAP_MS for a rhythm to still be "established".
                val hasEstablishedRhythm =
                    lastStepIntervalMs in 1..MAX_RHYTHM_GAP_MS && interval <= MAX_RHYTHM_GAP_MS
                val fitsRhythm =
                    !hasEstablishedRhythm ||
                        (interval >= lastStepIntervalMs * MIN_RHYTHM_RATIO &&
                            interval <= lastStepIntervalMs * MAX_RHYTHM_RATIO)
                if (interval > MIN_STEP_INTERVAL_MS && fitsRhythm) {
                    lastStepIntervalMs = if (interval <= MAX_RHYTHM_GAP_MS) interval else 0L
                    lastStepAtMs = now
                    stepsSinceStart += 1
                    Log.d(
                        "StepDetector",
                        "COUNTED step=$stepsSinceStart deviation=%.2f interval=${interval}ms".format(deviation),
                    )
                    onStep(stepsSinceStart)
                } else {
                    Log.d(
                        "StepDetector",
                        "REJECTED deviation=%.2f interval=${interval}ms lastRhythm=${lastStepIntervalMs}ms".format(deviation),
                    )
                }
            }
        } else {
            risingEdge = false
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
}
