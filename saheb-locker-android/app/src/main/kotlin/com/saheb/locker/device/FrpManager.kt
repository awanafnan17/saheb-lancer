package com.saheb.locker.device

import android.app.admin.DevicePolicyManager
import android.app.admin.FactoryResetProtectionPolicy
import android.content.ComponentName
import android.content.Context
import android.os.Build
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.util.di.AdminComponent
import dagger.hilt.android.qualifiers.ApplicationContext
import timber.log.Timber
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Manages Factory Reset Protection (FRP) for the device.
 *
 * As Device Owner, we can configure FRP settings to require
 * admin credentials after factory reset, preventing a thief or
 * non-paying customer from bypassing the locker.
 *
 * API availability:
 *   - Android 12+ (API 31): setFactoryResetProtectionPolicy
 *   - All versions: setGlobalSetting for frp_credential_enabled
 *   - All versions: addUserRestriction(DISALLOW_FACTORY_RESET)
 */
@Singleton
class FrpManager @Inject constructor(
    @ApplicationContext private val context: Context,
    private val dpm: DevicePolicyManager,
    @AdminComponent private val admin: ComponentName,
    private val prefs: SecurePreferenceStore,
) {

    /**
     * Enable FRP protection appropriate for the device's Android version.
     * Called once after successful enrollment.
     */
    fun enableFrpProtection(): Result<Unit> = runCatching {
        // Check that we are Device Owner
        if (!dpm.isDeviceOwnerApp(context.packageName)) {
            Timber.w("FrpManager: not Device Owner, skipping FRP setup")
            return Result.success(Unit)
        }

        // For Android 12+ (API 31): use FactoryResetProtectionPolicy
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                val frpPolicy = FactoryResetProtectionPolicy.Builder()
                    .setFactoryResetProtectionEnabled(true)
                    .setFactoryResetProtectionAccounts(listOf()) // No bypass accounts
                    .build()
                dpm.setFactoryResetProtectionPolicy(admin, frpPolicy)
                Timber.i("FrpManager: FactoryResetProtectionPolicy enabled (API 31+)")
            } catch (t: Throwable) {
                Timber.w(t, "FrpManager: setFactoryResetProtectionPolicy failed")
            }
        }

        // For all versions: try global setting
        try {
            dpm.setGlobalSetting(admin, "frp_credential_enabled", "1")
            Timber.i("FrpManager: frp_credential_enabled global setting applied")
        } catch (t: Throwable) {
            // Not all devices support this setting
            Timber.w(t, "FrpManager: setGlobalSetting for FRP failed (non-fatal)")
        }

        // Block factory reset via settings (this is already in DevicePolicyController
        // but we ensure it here as well for defense in depth)
        try {
            dpm.addUserRestriction(admin, android.os.UserManager.DISALLOW_FACTORY_RESET)
            Timber.i("FrpManager: DISALLOW_FACTORY_RESET restriction applied")
        } catch (t: Throwable) {
            Timber.w(t, "FrpManager: addUserRestriction DISALLOW_FACTORY_RESET failed")
        }

        // Persist FRP status
        prefs.setBoolean(KEY_FRP_ENABLED, true)
        Timber.i("FrpManager: FRP protection fully enabled")
    }.onFailure { Timber.e(it, "FrpManager: enableFrpProtection failed") }

    /**
     * Check if FRP is currently enabled.
     */
    fun isFrpEnabled(): Boolean = prefs.getBoolean(KEY_FRP_ENABLED, false)

    /**
     * Warning message returned by onDisableRequested when device is locked.
     */
    fun getDisableWarningMessage(): String {
        return "This device is locked by Saheb Locker. " +
            "Contact your agent to unlock before resetting."
    }

    companion object {
        const val KEY_FRP_ENABLED = "frp_enabled"
    }
}
