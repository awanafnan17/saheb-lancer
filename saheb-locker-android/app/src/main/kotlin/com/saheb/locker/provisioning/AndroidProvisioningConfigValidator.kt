package com.saheb.locker.provisioning

import javax.inject.Inject

class AndroidProvisioningConfigValidator @Inject constructor() : ProvisioningConfigValidator {
    private val decision = ProvisioningConfigValidatorDecision()

    override fun validate(config: ProvisioningAdminConfig?): Boolean {
        return decision.isValid(config)
    }
}
