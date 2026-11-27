package com.saheb.locker.provisioning

import javax.inject.Inject

class PostProvisioningCoordinatorImpl @Inject constructor(
    private val ownerStateProvider: OwnerStateProvider,
    private val configValidator: ProvisioningConfigValidator,
    private val store: ProvisioningStore,
    private val policyInitializer: DevicePolicyInitializer,
    private val workScheduler: PostProvisioningWorkScheduler
) : PostProvisioningCoordinator {

    override fun completeProvisioning(config: ProvisioningAdminConfig?): ProvisioningCompletionResult {
        // Step 1: Check owner role
        val isDO = ownerStateProvider.isDeviceOwner()
        val isPO = ownerStateProvider.isProfileOwner()
        if (!isDO && !isPO) {
            return ProvisioningCompletionResult.Failure(FailureReason.INVALID_OWNER)
        }

        // Idempotency check: if already completed, just schedule bootstrap work and return Success
        if (store.isProvisioningCompleted()) {
            if (!workScheduler.scheduleBootstrapWork()) {
                return ProvisioningCompletionResult.Failure(FailureReason.WORK_FAILED)
            }
            return ProvisioningCompletionResult.Success
        }

        // Step 2: Validate configuration
        if (!configValidator.validate(config)) {
            return ProvisioningCompletionResult.Failure(FailureReason.VALIDATION_FAILED)
        }

        // Step 3: Persist configuration
        if (!store.saveConfig(config!!)) {
            return ProvisioningCompletionResult.Failure(FailureReason.PERSISTENCE_FAILED)
        }

        // Step 4: Apply local policies
        if (!policyInitializer.initializePolicies()) {
            return ProvisioningCompletionResult.Failure(FailureReason.POLICY_FAILED)
        }

        // Step 5: Enqueue bootstrap work
        if (!workScheduler.scheduleBootstrapWork()) {
            return ProvisioningCompletionResult.Failure(FailureReason.WORK_FAILED)
        }

        // Step 6: Commit completion marker last
        try {
            store.setProvisioningCompleted(true)
        } catch (t: Throwable) {
            return ProvisioningCompletionResult.Failure(FailureReason.PERSISTENCE_FAILED)
        }

        return ProvisioningCompletionResult.Success
    }
}
