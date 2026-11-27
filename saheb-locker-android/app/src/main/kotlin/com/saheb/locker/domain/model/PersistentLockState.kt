package com.saheb.locker.domain.model

/**
 * Representation of the unified persistent lock-state.
 * This aligns with the database model and avoids defaulting to unlocked on error/missing state.
 */
enum class PersistentLockState {
    NO_STATE,          // Fresh install / not provisioned
    VALID_LOCKED,      // Explicitly locked
    VALID_UNLOCKED,    // Explicitly unlocked
    CORRUPTED          // Read failure / deserialization error / invalid state
}
