package com.saheb.locker.provisioning

data class ProvisioningModeRequest(
    val actionIsValid: Boolean,
    val allowedModes: List<Int>?,
    val fullyManagedMode: Int
)

sealed interface ProvisioningModeDecision {
    data class Success(val selectedMode: Int) : ProvisioningModeDecision
    data class Rejected(val reason: RejectionReason) : ProvisioningModeDecision
}

enum class RejectionReason {
    INVALID_ACTION,
    EMPTY_ALLOWED_MODES,
    FULLY_MANAGED_NOT_ALLOWED,
    MISSING_ALLOWED_MODES
}

class ProvisioningModeResolver {
    fun resolve(request: ProvisioningModeRequest): ProvisioningModeDecision {
        if (!request.actionIsValid) {
            return ProvisioningModeDecision.Rejected(RejectionReason.INVALID_ACTION)
        }
        val modes = request.allowedModes
            ?: return ProvisioningModeDecision.Rejected(RejectionReason.MISSING_ALLOWED_MODES)
        if (modes.isEmpty()) {
            return ProvisioningModeDecision.Rejected(RejectionReason.EMPTY_ALLOWED_MODES)
        }
        if (!modes.contains(request.fullyManagedMode)) {
            return ProvisioningModeDecision.Rejected(RejectionReason.FULLY_MANAGED_NOT_ALLOWED)
        }
        return ProvisioningModeDecision.Success(request.fullyManagedMode)
    }
}
