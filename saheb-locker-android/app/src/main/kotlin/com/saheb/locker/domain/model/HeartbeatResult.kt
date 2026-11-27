package com.saheb.locker.domain.model

/**
 * Result of a heartbeat round-trip. Carries both the backend's authoritative
 * lock status and any pending command.
 *
 * This intermediate type exists so that [HeartbeatService] can run the
 * reconciliation step (compare [backendLockStatus] vs local persisted
 * state) BEFORE processing the optional [command]. Without this, the
 * repository returns only a `DeviceCommand?` and the caller has no way
 * to know the backend's expected lock state when no command is pending.
 *
 * @property backendLockStatus  "locked" or "unlocked"  -  the backend's
 *     authoritative view. Null only when the server omits the field
 *     (legacy compat), in which case reconciliation is skipped.
 * @property command  a verified, parsed command if the backend had one
 *     pending; null otherwise.
 */
data class HeartbeatResult(
    val backendLockStatus: String?,
    val command: DeviceCommand?,
)
