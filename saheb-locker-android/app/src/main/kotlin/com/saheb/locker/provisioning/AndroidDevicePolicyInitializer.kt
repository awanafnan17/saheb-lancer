package com.saheb.locker.provisioning

import com.saheb.locker.device.DevicePolicyController
import javax.inject.Inject

class AndroidDevicePolicyInitializer @Inject constructor(
    private val policyController: DevicePolicyController
) : DevicePolicyInitializer {
    override fun initializePolicies(): Boolean {
        return policyController.enforceCompliance().isSuccess
    }
}
