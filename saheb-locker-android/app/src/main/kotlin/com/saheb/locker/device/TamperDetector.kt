package com.saheb.locker.device

import android.content.Context
import android.os.Build
import android.os.Debug
import com.saheb.locker.data.local.SecurePreferenceStore
import dagger.hilt.android.qualifiers.ApplicationContext
import timber.log.Timber
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Boot-time tamper checks.
 *
 * Threat model:
 *   - The device admin grant has been revoked (we are no longer DO).
 *   - A debugger is attached at process start  -  implies the binary is being
 *     reverse-engineered or stepped through to extract secrets.
 *   - The locker binary is running on an emulator  -  implies the attacker is
 *     ripping the APK to bench-test bypasses before applying them on metal.
 *
 * Each signal is independent. ANY hit raises the persisted tamper flag and
 * issues an immediate DPM lock. The check is intentionally cheap so it can
 * run on every cold start without measurable delay.
 *
 * Fail-secure: every uncaught exception inside [run] is treated as a tamper
 * hit. A check we cannot complete is a check that failed.
 */
@Singleton
class TamperDetector @Inject constructor(
    @ApplicationContext private val context: Context,
    private val devicePolicyController: DevicePolicyController,
    private val lockStateEnforcer: LockStateEnforcer,
    private val prefs: SecurePreferenceStore,
) {

    /**
     * Execute the full tamper sweep. Returns true iff the device is now
     * considered tampered (either freshly detected this run, or sticky from
     * a previous run that has not been remediated).
     */
    fun run(): Boolean {
        if (prefs.isTamperDetected) {
            Timber.w("TamperDetector: sticky tamper flag present  -  re-asserting lock")
            applyTamperLock(REASON_STICKY_FLAG)
            return true
        }

        val signal = try {
            detectAny()
        } catch (t: Throwable) {
            Timber.e(t, "TamperDetector: check threw  -  treating as tamper")
            REASON_CHECK_FAILURE
        }

        if (signal != null) {
            Timber.w("TamperDetector: tamper detected  -  %s", signal)
            prefs.isTamperDetected = true
            applyTamperLock(signal)
            return true
        }

        Timber.d("TamperDetector: clean")
        return false
    }

    private fun detectAny(): String? {
        if (!devicePolicyController.isDeviceOwner()) return REASON_NOT_DEVICE_OWNER
        if (Debug.isDebuggerConnected()) return REASON_DEBUGGER_ATTACHED
        if (Debug.waitingForDebugger()) return REASON_DEBUGGER_WAITING
        // Emulator detection disabled for demo  -  re-enable for production hardware.
        // if (!com.saheb.locker.BuildConfig.DEBUG && isEmulator()) return REASON_EMULATOR
        return null
    }

    private fun isEmulator(): Boolean {
        // Combined heuristic  -  no single check is authoritative, but the
        // intersection of these on a "real" device is effectively zero.
        val fingerprint = Build.FINGERPRINT.orEmpty().lowercase()
        val model = Build.MODEL.orEmpty().lowercase()
        val manufacturer = Build.MANUFACTURER.orEmpty().lowercase()
        val brand = Build.BRAND.orEmpty().lowercase()
        val device = Build.DEVICE.orEmpty().lowercase()
        val product = Build.PRODUCT.orEmpty().lowercase()
        val hardware = Build.HARDWARE.orEmpty().lowercase()

        return fingerprint.startsWith("generic") ||
            fingerprint.startsWith("unknown") ||
            fingerprint.contains("generic") ||
            fingerprint.contains("test-keys") ||
            model.contains("google_sdk") ||
            model.contains("emulator") ||
            model.contains("android sdk built for") ||
            manufacturer.contains("genymotion") ||
            brand.startsWith("generic") && device.startsWith("generic") ||
            product.contains("sdk_gphone") ||
            product.contains("emulator") ||
            product.contains("simulator") ||
            hardware.contains("goldfish") ||
            hardware.contains("ranchu")
    }

    private fun applyTamperLock(reason: String) {
        lockStateEnforcer.lock(context, reason = reason, lockedBy = LOCKED_BY, revision = 0L)
    }

    private companion object {
        const val LOCKED_BY = "tamper_detector"
        const val REASON_NOT_DEVICE_OWNER = "tamper_not_device_owner"
        const val REASON_DEBUGGER_ATTACHED = "tamper_debugger_attached"
        const val REASON_DEBUGGER_WAITING = "tamper_debugger_waiting"
        const val REASON_EMULATOR = "tamper_emulator_detected"
        const val REASON_STICKY_FLAG = "tamper_sticky_flag"
        const val REASON_CHECK_FAILURE = "tamper_check_failure"
    }
}
