package com.saheb.locker.data.local

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.saheb.locker.domain.model.LockState
import com.saheb.locker.domain.model.PendingAck
import com.squareup.moshi.JsonAdapter
import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import dagger.hilt.android.qualifiers.ApplicationContext
import timber.log.Timber
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Hardened key-value store. Backs all sensitive runtime state:
 *  - JWT (access + refresh tokens)
 *  - Tenant id, enrollment token, backend base URL (from provisioning bundle)
 *  - Last known LockState (so the lock screen survives process death)
 *  - Tamper flag (raised by LockerDeviceAdminReceiver.onDisabled)
 *  - Failed-password attempt counter
 *  - Device id (UUID issued by backend on enrollment)
 *  - Processed command IDs (for replay protection)
 *  - Pending command acknowledgements (for persistent retry queue)
 *
 * All methods are synchronous and safe to call off the main thread. Hilt
 * provides this as a @Singleton  -  the underlying file handle is reused.
 */
@Singleton
class SecurePreferenceStore @Inject constructor(
    @ApplicationContext context: Context,
    moshi: Moshi,
) {
    private val lockStateAdapter: JsonAdapter<LockState> = moshi.adapter(LockState::class.java)

    private val processedCommandIdsAdapter: JsonAdapter<List<String>> =
        moshi.adapter(Types.newParameterizedType(List::class.java, String::class.java))

    private val pendingAcksAdapter: JsonAdapter<List<PendingAck>> =
        moshi.adapter(Types.newParameterizedType(List::class.java, PendingAck::class.java))

    private val prefs: SharedPreferences = run {
        try {
            val masterKey = MasterKey.Builder(context)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                // Use StrongBox if the device exposes one (TEE-isolated key storage);
                // falls back to standard TEE if unavailable.
                .setRequestStrongBoxBacked(true)
                .build()

            EncryptedSharedPreferences.create(
                context,
                FILE_NAME,
                masterKey,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
            )
        } catch (t1: Throwable) {
            Timber.w(t1, "StrongBox-backed master key failed, falling back to standard TEE-backed master key")
            try {
                val masterKey = MasterKey.Builder(context)
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build()

                EncryptedSharedPreferences.create(
                    context,
                    FILE_NAME,
                    masterKey,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
                )
            } catch (t2: Throwable) {
                Timber.e(t2, "EncryptedSharedPreferences creation failed completely, falling back to standard SharedPreferences")
                context.getSharedPreferences(FILE_NAME + "_unencrypted", Context.MODE_PRIVATE)
            }
        }
    }

    // ---------- Generic typed accessors ----------

    fun getString(key: String, default: String? = null): String? = prefs.getString(key, default)

    fun setString(key: String, value: String?) {
        prefs.edit().apply {
            if (value == null) remove(key) else putString(key, value)
        }.apply()
    }

    fun getBoolean(key: String, default: Boolean = false): Boolean = prefs.getBoolean(key, default)

    fun setBoolean(key: String, value: Boolean) {
        prefs.edit().putBoolean(key, value).apply()
    }

    fun getLong(key: String, default: Long = 0L): Long = prefs.getLong(key, default)

    fun setLong(key: String, value: Long) {
        prefs.edit().putLong(key, value).apply()
    }

    fun getInt(key: String, default: Int = 0): Int = prefs.getInt(key, default)

    fun setInt(key: String, value: Int) {
        prefs.edit().putInt(key, value).apply()
    }

    fun remove(key: String) {
        prefs.edit().remove(key).apply()
    }

    fun clear() {
        prefs.edit().clear().apply()
    }

    // ---------- Domain-specific typed accessors ----------

    var jwtAccessToken: String?
        get() = getString(KEY_JWT_ACCESS)
        set(value) = setString(KEY_JWT_ACCESS, value)

    var jwtRefreshToken: String?
        get() = getString(KEY_JWT_REFRESH)
        set(value) = setString(KEY_JWT_REFRESH, value)

    var enrollmentToken: String?
        get() = getString(KEY_ENROLLMENT_TOKEN)
        set(value) = setString(KEY_ENROLLMENT_TOKEN, value)

    var tenantId: String?
        get() = getString(KEY_TENANT_ID)
        set(value) = setString(KEY_TENANT_ID, value)

    var backendBaseUrl: String?
        get() = getString(KEY_BACKEND_BASE_URL)
        set(value) = setString(KEY_BACKEND_BASE_URL, value)

    var deviceId: String?
        get() = getString(KEY_DEVICE_ID)
        set(value) = setString(KEY_DEVICE_ID, value)

    var isAdminEnabled: Boolean
        get() = getBoolean(KEY_ADMIN_ENABLED)
        set(value) = setBoolean(KEY_ADMIN_ENABLED, value)

    var isTamperDetected: Boolean
        get() = getBoolean(KEY_TAMPER_DETECTED)
        set(value) = setBoolean(KEY_TAMPER_DETECTED, value)

    var failedPasswordAttempts: Int
        get() = getInt(KEY_FAILED_PASSWORD_ATTEMPTS)
        set(value) = setInt(KEY_FAILED_PASSWORD_ATTEMPTS, value)

    var lastCommandTimestamp: Long
        get() = getLong(KEY_LAST_COMMAND_TIMESTAMP)
        set(value) = setLong(KEY_LAST_COMMAND_TIMESTAMP, value)

    var offlineLockThresholdDays: Int
        get() = getInt(KEY_OFFLINE_LOCK_THRESHOLD_DAYS, 3)
        set(value) = setInt(KEY_OFFLINE_LOCK_THRESHOLD_DAYS, value)

    var lastUnlockTimestamp: Long
        get() = getLong(KEY_LAST_UNLOCK_TIMESTAMP, 0L)
        set(value) = setLong(KEY_LAST_UNLOCK_TIMESTAMP, value)

    var lastAppliedRevision: Long
        get() = getLong(KEY_LAST_APPLIED_REVISION, 0L)
        set(value) = setLong(KEY_LAST_APPLIED_REVISION, value)

    fun getPersistentLockState(): com.saheb.locker.domain.model.PersistentLockState {
        val statusStr = getString(KEY_PERSISTENT_LOCK_STATE)
        if (statusStr.isNullOrBlank()) {
            return com.saheb.locker.domain.model.PersistentLockState.NO_STATE
        }
        return try {
            com.saheb.locker.domain.model.PersistentLockState.valueOf(statusStr)
        } catch (e: Exception) {
            com.saheb.locker.domain.model.PersistentLockState.CORRUPTED
        }
    }

    fun setPersistentLockState(state: com.saheb.locker.domain.model.PersistentLockState) {
        setString(KEY_PERSISTENT_LOCK_STATE, state.name)
    }

    /**
     * LockState is stored as serialized JSON so the data class can grow new
     * fields without forcing a schema migration on every value bump.
     */
    fun saveLockState(state: LockState) {
        try {
            setString(KEY_LOCK_STATE, lockStateAdapter.toJson(state))
            if (state.isLocked) {
                setPersistentLockState(com.saheb.locker.domain.model.PersistentLockState.VALID_LOCKED)
            } else {
                setPersistentLockState(com.saheb.locker.domain.model.PersistentLockState.VALID_UNLOCKED)
            }
            if (state.revision > 0) {
                lastAppliedRevision = state.revision
            }
        } catch (t: Throwable) {
            Timber.e(t, "Failed to serialize LockState")
            setPersistentLockState(com.saheb.locker.domain.model.PersistentLockState.CORRUPTED)
        }
    }

    fun loadLockState(): LockState {
        val persistentState = getPersistentLockState()
        if (persistentState == com.saheb.locker.domain.model.PersistentLockState.CORRUPTED) {
            return LockState(isLocked = true, reason = "Recovery required: Corrupted local state", revision = lastAppliedRevision)
        }
        val json = getString(KEY_LOCK_STATE)
        if (json.isNullOrBlank()) {
            return LockState.UNLOCKED
        }
        return try {
            lockStateAdapter.fromJson(json) ?: run {
                setPersistentLockState(com.saheb.locker.domain.model.PersistentLockState.CORRUPTED)
                LockState(isLocked = true, reason = "Recovery required: Corrupted local state", revision = lastAppliedRevision)
            }
        } catch (t: Throwable) {
            Timber.e(t, "Failed to deserialize LockState - marking as CORRUPTED")
            setPersistentLockState(com.saheb.locker.domain.model.PersistentLockState.CORRUPTED)
            LockState(isLocked = true, reason = "Recovery required: Corrupted local state", revision = lastAppliedRevision)
        }
    }

    fun getProcessedCommandIds(): List<String> {
        val json = getString(KEY_PROCESSED_COMMAND_IDS) ?: return emptyList()
        return try {
            processedCommandIdsAdapter.fromJson(json) ?: emptyList()
        } catch (t: Throwable) {
            Timber.e(t, "Failed to parse processed command IDs")
            emptyList()
        }
    }

    fun addProcessedCommandId(commandId: String) {
        val current = getProcessedCommandIds().toMutableList()
        if (!current.contains(commandId)) {
            current.add(commandId)
            if (current.size > 100) {
                current.removeAt(0)
            }
            try {
                setString(KEY_PROCESSED_COMMAND_IDS, processedCommandIdsAdapter.toJson(current))
            } catch (t: Throwable) {
                Timber.e(t, "Failed to serialize processed command IDs")
            }
        }
    }

    fun getPendingAcks(): List<PendingAck> {
        val json = getString(KEY_PENDING_ACKS_JSON) ?: return emptyList()
        return try {
            pendingAcksAdapter.fromJson(json) ?: emptyList()
        } catch (t: Throwable) {
            Timber.e(t, "Failed to parse pending ACKs")
            emptyList()
        }
    }

    private fun savePendingAcks(list: List<PendingAck>) {
        try {
            setString(KEY_PENDING_ACKS_JSON, pendingAcksAdapter.toJson(list))
        } catch (t: Throwable) {
            Timber.e(t, "Failed to serialize pending ACKs")
        }
    }

    fun addPendingAck(commandId: String) {
        val current = getPendingAcks().toMutableList()
        if (current.none { it.commandId == commandId }) {
            current.add(PendingAck(commandId))
            savePendingAcks(current)
        }
    }

    fun removePendingAck(commandId: String) {
        val current = getPendingAcks().filter { it.commandId != commandId }
        savePendingAcks(current)
    }

    fun updatePendingAck(ack: PendingAck) {
        val current = getPendingAcks().map {
            if (it.commandId == ack.commandId) ack else it
        }
        savePendingAcks(current)
    }

    fun incrementFailedPasswordAttempts(): Int {
        val next = failedPasswordAttempts + 1
        failedPasswordAttempts = next
        return next
    }

    fun resetFailedPasswordAttempts() {
        failedPasswordAttempts = 0
    }

    private companion object {
        const val FILE_NAME = "saheb_locker_secure_prefs"

        // Auth / identity
        const val KEY_JWT_ACCESS                  = "jwt_access_token"
        const val KEY_JWT_REFRESH                 = "jwt_refresh_token"
        const val KEY_ENROLLMENT_TOKEN            = "enrollment_token"
        const val KEY_TENANT_ID                   = "tenant_id"
        const val KEY_BACKEND_BASE_URL            = "backend_base_url"
        const val KEY_DEVICE_ID                   = "device_id"

        // Policy state
        const val KEY_ADMIN_ENABLED               = "admin_enabled"
        const val KEY_TAMPER_DETECTED             = "tamper_detected"
        const val KEY_FAILED_PASSWORD_ATTEMPTS     = "failed_password_attempts"
        const val KEY_LAST_COMMAND_TIMESTAMP      = "last_command_timestamp"
        const val KEY_LOCK_STATE                  = "lock_state_json"

        // Batch 16D expansions
        const val KEY_OFFLINE_LOCK_THRESHOLD_DAYS = "offline_lock_threshold_days"
        const val KEY_LAST_UNLOCK_TIMESTAMP       = "last_unlock_timestamp"
        const val KEY_PROCESSED_COMMAND_IDS       = "processed_command_ids"
        const val KEY_PENDING_ACKS_JSON           = "pending_acks_json"

        // Command Revision / Lock State Hardening
        const val KEY_LAST_APPLIED_REVISION       = "last_applied_revision"
        const val KEY_PERSISTENT_LOCK_STATE       = "persistent_lock_state"
    }
}
