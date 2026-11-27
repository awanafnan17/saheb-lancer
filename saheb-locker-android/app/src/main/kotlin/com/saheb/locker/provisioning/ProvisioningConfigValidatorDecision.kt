package com.saheb.locker.provisioning

class ProvisioningConfigValidatorDecision {
    fun isValid(config: ProvisioningAdminConfig?): Boolean {
        if (config == null) return false
        val url = config.serverUrl
        val token = config.enrollmentToken
        if (url.isNullOrBlank()) return false
        if (token.isNullOrBlank()) return false

        return try {
            val trimmed = url.trim()
            trimmed.startsWith("http://", ignoreCase = true) || trimmed.startsWith("https://", ignoreCase = true)
        } catch (t: Throwable) {
            false
        }
    }
}
