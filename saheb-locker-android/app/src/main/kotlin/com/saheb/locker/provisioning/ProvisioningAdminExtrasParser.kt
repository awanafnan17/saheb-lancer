package com.saheb.locker.provisioning

import android.os.PersistableBundle

data class ProvisioningAdminConfig(
    val serverUrl: String?,
    val enrollmentToken: String?,
    val tenantId: String?
)

sealed interface ProvisioningExtrasParseResult {
    data class Success(val config: ProvisioningAdminConfig) : ProvisioningExtrasParseResult
    data class Failure(val reason: String) : ProvisioningExtrasParseResult
}

interface ProvisioningAdminExtrasParser {
    fun parse(extras: PersistableBundle?): ProvisioningExtrasParseResult
}
