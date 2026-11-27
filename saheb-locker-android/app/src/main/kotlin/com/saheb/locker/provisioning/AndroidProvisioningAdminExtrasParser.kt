package com.saheb.locker.provisioning

import android.os.PersistableBundle
import javax.inject.Inject

class AndroidProvisioningAdminExtrasParser @Inject constructor() : ProvisioningAdminExtrasParser {

    override fun parse(extras: PersistableBundle?): ProvisioningExtrasParseResult {
        if (extras == null) {
            return ProvisioningExtrasParseResult.Failure("Extras bundle is null")
        }

        val serverUrl = extras.getString("backend_base_url")
            ?: extras.getString("server_url")

        val enrollmentToken = extras.getString("enrollment_token")

        val tenantId = extras.getString("tenant_id")

        return ProvisioningExtrasParseResult.Success(
            ProvisioningAdminConfig(
                serverUrl = serverUrl?.trim()?.takeIf { it.isNotEmpty() },
                enrollmentToken = enrollmentToken?.trim()?.takeIf { it.isNotEmpty() },
                tenantId = tenantId?.trim()?.takeIf { it.isNotEmpty() }
            )
        )
    }
}
