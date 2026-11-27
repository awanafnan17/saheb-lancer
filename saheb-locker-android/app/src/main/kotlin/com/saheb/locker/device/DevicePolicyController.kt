package com.saheb.locker.device

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.UserManager
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.domain.model.LockState
import com.saheb.locker.ui.LockedScreenActivity
import com.saheb.locker.util.di.AdminComponent
import dagger.hilt.android.qualifiers.ApplicationContext
import timber.log.Timber
import javax.inject.Inject
import javax.inject.Singleton

/**
 * The single authority that talks to DevicePolicyManager.
 *
 * Design notes  -  these are non-obvious and worth keeping documented:
 *
 *  1. Every public method returns Result<T>. Framework calls can throw
 *     SecurityException at any moment if the admin grant is yanked between
 *     callsites (e.g., during a failed factory reset attempt). Callers want
 *     a deterministic failure mode, not an exception bubbling into a Worker.
 *
 *  2. We never assume DO state  -  `requireDeviceOwner()` runs at the top of
 *     every mutating method. A locked device whose admin grant gets revoked
 *     will fail fast with a logged, actionable error instead of throwing
 *     SecurityException at random callsites.
 *
 *  3. State persistence is co-located. lock() writes the LockState BEFORE
 *     calling DPM so that even if the DPM call kills our process (it can,
 *     particularly on lockNow()), the state survives. Read order:
 *     persist → DPM → confirm.
 *
 *  4. We do NOT call Activity.startLockTask() here  -  LockTask requires an
 *     Activity context. Whitelisting (setLockTaskPackages) lives here; the
 *     UI in Step 5 calls startLockTask() against a kiosk Activity.
 *
 *  5. setStatusBarDisabled returns Boolean. We propagate that  -  a `false`
 *     return is silent in DPM but means the policy didn't take effect
 *     (e.g., on a tablet with no status bar). We log it but still report
 *     Result.success() because the absence of a status bar is not a failure.
 */
@Singleton
class DevicePolicyController @Inject constructor(
    @ApplicationContext private val context: Context,
    private val dpm: DevicePolicyManager,
    private val userManager: UserManager,
    @AdminComponent private val admin: ComponentName,
    private val prefs: SecurePreferenceStore,
) {

    // region -------- Admin / DO state queries --------

    /**
     * True iff this app is the active Device Owner of the current user.
     * Profile Owner status is intentionally not collapsed in here  -  the
     * locker's threat model only treats DO as fully trusted.
     */
    fun isDeviceOwner(): Boolean = try {
        dpm.isDeviceOwnerApp(context.packageName)
    } catch (t: Throwable) {
        Timber.e(t, "isDeviceOwnerApp threw  -  treating as not DO")
        false
    }

    /** True iff the receiver is at least an active admin (DO or PO). */
    fun isAdminActive(): Boolean = try {
        dpm.isAdminActive(admin)
    } catch (t: Throwable) {
        Timber.e(t, "isAdminActive threw")
        false
    }

    // endregion

    // region -------- Lock / Unlock --------

    /**
     * Enforce remote lock. Persists the new LockState first so a process
     * death between persistence and DPM call results in lock-on-recovery,
     * not unlock-on-recovery (fail-secure).
     */
    fun lock(reason: String, lockedBy: String): Result<Unit> = runCatching {
        requireDeviceOwner()

        val state = LockState(
            isLocked = true,
            reason = reason,
            lockedAt = System.currentTimeMillis(),
            lockedBy = lockedBy,
        )
        prefs.saveLockState(state)
        Timber.i("Persisted lock state by=%s reason=%s", lockedBy, reason)

        // Disable everything that could be used to bypass the lock screen.
        dpm.setKeyguardDisabledFeatures(
            admin,
            DevicePolicyManager.KEYGUARD_DISABLE_FEATURES_ALL,
        )

        // Hide the status bar so the user can't pull notifications or settings.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val statusBarDisabled = dpm.setStatusBarDisabled(admin, true)
            if (!statusBarDisabled) {
                Timber.w("setStatusBarDisabled(true) returned false  -  no status bar to hide")
            }
        } else {
            Timber.i("setStatusBarDisabled(true) is not supported on API %d", Build.VERSION.SDK_INT)
        }

        // Whitelist ourselves for LockTask so a kiosk Activity (Step 5) can
        // pin itself without tripping the user-confirmation dialog.
        runCatching {
            dpm.setLockTaskPackages(admin, arrayOf(context.packageName))
        }.onFailure { Timber.w(it, "setLockTaskPackages failed (non-fatal)") }

        // Send the device to the keyguard immediately.
        dpm.lockNow()
        Timber.i("Device locked successfully")

        // Launch the fullscreen LockedScreenActivity kiosk overlay
        try {
            val intent = LockedScreenActivity.newIntent(context)
            context.startActivity(intent)
        } catch (e: android.content.ActivityNotFoundException) {
            Timber.e(e, "ActivityNotFoundException launching LockedScreenActivity")
        } catch (e: SecurityException) {
            Timber.e(e, "SecurityException launching LockedScreenActivity")
        } catch (t: Throwable) {
            Timber.e(t, "Unexpected error launching LockedScreenActivity")
        }
    }.onFailure { Timber.e(it, "lock() failed") }

    /**
     * Reverse the lock. We do NOT clear hardening restrictions
     * (factory-reset block, safe-boot block, debugging block)  -  those
     * remain compliance-on for the lifetime of the device's enrollment.
     */
    fun unlockDevice(): Result<Unit> = runCatching {
        requireDeviceOwner()

        // Restore normal keyguard features.
        dpm.setKeyguardDisabledFeatures(
            admin,
            DevicePolicyManager.KEYGUARD_DISABLE_FEATURES_NONE,
        )

        // Re-enable status bar.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            dpm.setStatusBarDisabled(admin, false)
        }

        // Remove ourselves from LockTask whitelist so the user can navigate freely.
        runCatching {
            dpm.setLockTaskPackages(admin, emptyArray())
        }.onFailure { Timber.w(it, "Clearing LockTask whitelist failed (non-fatal)") }

        prefs.saveLockState(LockState.UNLOCKED)
        Timber.i("Device unlocked successfully")
    }.onFailure { Timber.e(it, "unlockDevice() failed") }

    // endregion

    // region -------- UI surface restrictions --------

    fun disableStatusBar(): Result<Unit> = runCatching {
        requireDeviceOwner()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val ok = dpm.setStatusBarDisabled(admin, true)
            Timber.i("disableStatusBar -> $ok")
        } else {
            Timber.i("disableStatusBar is not supported on API %d", Build.VERSION.SDK_INT)
        }
    }.onFailure { Timber.e(it, "disableStatusBar failed") }
 
    fun enableStatusBar(): Result<Unit> = runCatching {
        requireDeviceOwner()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val ok = dpm.setStatusBarDisabled(admin, false)
            Timber.i("enableStatusBar -> $ok")
        } else {
            Timber.i("enableStatusBar is not supported on API %d", Build.VERSION.SDK_INT)
        }
    }.onFailure { Timber.e(it, "enableStatusBar failed") }

    // endregion

    // region -------- System-level hardening --------

    /**
     * Block factory reset via Settings. Note: physical recovery-mode reset
     * still works  -  there is no Android API to block bootloader-level wipe.
     */
    fun blockFactoryReset(): Result<Unit> = runCatching {
        requireDeviceOwner()
        dpm.addUserRestriction(admin, UserManager.DISALLOW_FACTORY_RESET)
        // Also block the user from adding accounts that could trigger
        // factory-reset-protection bypass flows.
        dpm.addUserRestriction(admin, UserManager.DISALLOW_MODIFY_ACCOUNTS)
        Timber.i("Factory reset blocked")
    }.onFailure { Timber.e(it, "blockFactoryReset failed") }

    fun blockSafeBoot(): Result<Unit> = runCatching {
        requireDeviceOwner()
        dpm.addUserRestriction(admin, UserManager.DISALLOW_SAFE_BOOT)
        Timber.i("Safe boot blocked")
    }.onFailure { Timber.e(it, "blockSafeBoot failed") }

    fun disableUsbDebugging(): Result<Unit> = runCatching {
        requireDeviceOwner()
        // DISALLOW_DEBUGGING_FEATURES disables USB/Wireless debugging and
        // also hides developer options on devices that respect it.
        dpm.addUserRestriction(admin, UserManager.DISALLOW_DEBUGGING_FEATURES)
        Timber.i("USB debugging disabled")
    }.onFailure { Timber.e(it, "disableUsbDebugging failed") }

    // endregion

    // region -------- Uninstall control --------

    fun preventAppUninstall(packageName: String): Result<Unit> = runCatching {
        requireDeviceOwner()
        require(packageName.isNotBlank()) { "packageName must not be blank" }
        dpm.setUninstallBlocked(admin, packageName, true)
        Timber.i("Uninstall blocked for %s", packageName)
    }.onFailure { Timber.e(it, "preventAppUninstall failed for %s", packageName) }

    fun allowAppUninstall(packageName: String): Result<Unit> = runCatching {
        requireDeviceOwner()
        require(packageName.isNotBlank()) { "packageName must not be blank" }
        dpm.setUninstallBlocked(admin, packageName, false)
        Timber.i("Uninstall allowed for %s", packageName)
    }.onFailure { Timber.e(it, "allowAppUninstall failed for %s", packageName) }

    // endregion

    // region -------- Persisted lock state --------

    /** Source-of-truth lock state, read from the encrypted store. */
    fun getCurrentLockState(): LockState = prefs.loadLockState()

    // endregion

    // region -------- Permanent screen lock helpers --------

    /**
     * "Permanent" here means: keyguard-bypass features are disabled, status
     * bar is hidden, LockTask whitelist is set, AND we ride lockNow(). The
     * user's existing PIN/pattern still authenticates them  -  we only remove
     * shortcuts (fingerprint, face unlock, trust agents, notifications).
     *
     * The actual kiosk-style pinned activity is started from the UI layer
     * because LockTask requires an Activity context.
     */
    fun setScreenLockPermanently(): Result<Unit> = runCatching {
        requireDeviceOwner()
        dpm.setKeyguardDisabledFeatures(
            admin,
            DevicePolicyManager.KEYGUARD_DISABLE_FEATURES_ALL,
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            dpm.setStatusBarDisabled(admin, true)
        }
        runCatching {
            dpm.setLockTaskPackages(admin, arrayOf(context.packageName))
        }.onFailure { Timber.w(it, "setLockTaskPackages failed (non-fatal)") }
        dpm.lockNow()
        Timber.i("Screen lock applied permanently")
    }.onFailure { Timber.e(it, "setScreenLockPermanently failed") }

    fun enforceCompliance(): Result<Unit> = runCatching {
        requireDeviceOwner()
        
        blockFactoryReset().onFailure { Timber.e(it, "enforceCompliance: blockFactoryReset failed") }
        blockSafeBoot().onFailure { Timber.e(it, "enforceCompliance: blockSafeBoot failed") }
        disableUsbDebugging().onFailure { Timber.e(it, "enforceCompliance: disableUsbDebugging failed") }
        preventAppUninstall(context.packageName).onFailure { Timber.e(it, "enforceCompliance: preventAppUninstall failed") }
        
        Timber.i("Compliance policies enforced successfully")
    }.onFailure { Timber.e(it, "enforceCompliance failed") }

    // endregion

    // region -------- Internal --------

    private fun requireDeviceOwner() {
        if (!isDeviceOwner()) {
            throw IllegalStateException(
                "Operation requires Device Owner. Current package=${context.packageName} is not DO.",
            )
        }
    }

    // endregion
}
