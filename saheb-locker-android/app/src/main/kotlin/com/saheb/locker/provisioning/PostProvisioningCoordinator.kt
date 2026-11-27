package com.saheb.locker.provisioning

sealed interface ProvisioningCompletionResult {
    data object Success : ProvisioningCompletionResult
    data class Failure(val reason: FailureReason) : ProvisioningCompletionResult
}

enum class FailureReason {
    INVALID_OWNER,
    VALIDATION_FAILED,
    PERSISTENCE_FAILED,
    POLICY_FAILED,
    WORK_FAILED
}

interface PostProvisioningCoordinator {
    fun completeProvisioning(config: ProvisioningAdminConfig?): ProvisioningCompletionResult
}
