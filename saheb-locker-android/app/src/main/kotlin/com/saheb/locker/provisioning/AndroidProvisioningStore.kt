package com.saheb.locker.provisioning

import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.device.LockerDeviceAdminReceiver
import timber.log.Timber
import javax.inject.Inject

class AndroidProvisioningStore @Inject constructor(
    private val prefs: SecurePreferenceStore
) : ProvisioningStore {

    override fun isProvisioningCompleted(): Boolean =
        prefs.getBoolean("provisioning_completed", false)

    override fun setProvisioningCompleted(completed: Boolean) {
        prefs.setBoolean("provisioning_completed", completed)
    }

    override fun saveConfig(config: ProvisioningAdminConfig): Boolean {
        return try {
            val url = config.serverUrl
            if (!url.isNullOrBlank()) {
                val normalized = LockerDeviceAdminReceiver.normalizeAndValidateUrl(url)
                if (!normalized.isNullOrBlank() && prefs.backendBaseUrl.isNullOrBlank()) {
                    prefs.backendBaseUrl = normalized
                    Timber.i("AndroidProvisioningStore: Saved backendBaseUrl to SecurePreferenceStore")
                }
            }

            if (!config.enrollmentToken.isNullOrBlank() && prefs.enrollmentToken.isNullOrBlank()) {
                prefs.enrollmentToken = config.enrollmentToken
                Timber.i("AndroidProvisioningStore: Saved enrollmentToken to SecurePreferenceStore")
            }

            if (!config.tenantId.isNullOrBlank() && prefs.tenantId.isNullOrBlank()) {
                prefs.tenantId = config.tenantId
                Timber.i("AndroidProvisioningStore: Saved tenantId to SecurePreferenceStore")
            }
            true
        } catch (t: Throwable) {
            Timber.e(t, "AndroidProvisioningStore: saveConfig failed")
            false
        }
    }
}
