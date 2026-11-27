package com.saheb.locker.service

import android.content.Context
import androidx.hilt.work.HiltWorker
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.saheb.locker.data.local.SecurePreferenceStore
import com.saheb.locker.data.repository.DeviceRepository
import com.saheb.locker.domain.model.PendingAck
import com.saheb.locker.device.DevicePolicyController
import com.saheb.locker.device.LockStateEnforcer
import com.saheb.locker.domain.model.DeviceCommand
import com.saheb.locker.domain.model.HeartbeatResult
import com.saheb.locker.ui.LockedScreenActivity
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject
import timber.log.Timber
import java.util.concurrent.TimeUnit

/**
 * Watchdog poller for backend commands AND lock-state reconciliation.
 *
 * Sits alongside HeartbeatService  -  the service does the high-frequency 5-min
 * loop, this worker fires every 15 minutes via WorkManager. The redundancy is
 * deliberate: if the foreground service is killed (Doze, OEM aggressive task
 * killers, OOM), the worker still drags the device back into sync.
 *
 * Like HeartbeatService, this worker performs lock-state reconciliation:
 *   1. Poll GET /devices/{deviceId}/status → receives lockStatus + command.
 *   2. Compare backend lockStatus vs local persisted state.
 *   3. If diverged → enforce backend truth.
 *   4. Then process any pending signed command.
 *
 * Returns:
 *   - Result.success() when the poll completes (with or without a command).
 *     A "no command" result is still success  -  there is nothing to retry.
 *   - Result.retry() when the poll fails (network / auth / 5xx). WorkManager
 *     applies exponential backoff so we don't hammer a flapping backend.
 */
@HiltWorker
class CommandWorker @AssistedInject constructor(
    @Assisted private val context: Context,
    @Assisted params: WorkerParameters,
    private val repository: DeviceRepository,
    private val policyController: DevicePolicyController,
    private val prefs: SecurePreferenceStore,
    private val lockStateEnforcer: LockStateEnforcer,
) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        val deviceId = prefs.deviceId
        if (deviceId.isNullOrBlank()) {
            Timber.d("CommandWorker  -  no deviceId yet, nothing to poll")
            return Result.success()
        }

        val outcome = repository.pollPendingCommand(deviceId)
        return outcome.fold(
            onSuccess = { heartbeatResult ->
                // Step A: Reconcile backend lockStatus vs local state (fail-secure lock-only)
                reconcileLockState(heartbeatResult.backendLockStatus)

                // Step B: Process any pending command.
                applyCommand(heartbeatResult.command, deviceId)

                // Step C: Drain any pending ACKs
                drainPendingAcks(deviceId)

                Result.success()
            },
            onFailure = { t ->
                Timber.w(t, "CommandWorker poll failed  -  requesting retry")
                Result.retry()
            },
        )
    }

    /**
     * Authoritative lock-state reconciliation.
     * Only auto-locks if backend wants locked and device is unlocked.
     * NEVER automatically unlocks the device here.
     */
    private fun reconcileLockState(backendLockStatus: String?) {
        if (backendLockStatus == null) {
            Timber.d("CommandWorker reconciliation: backend lockStatus is null  -  skipping")
            return
        }

        val localState = policyController.getCurrentLockState()
        val backendWantsLocked = backendLockStatus.equals("locked", ignoreCase = true)
        val localIsLocked = localState.isLocked

        if (backendWantsLocked && !localIsLocked) {
            // Check grace period to prevent unlock-relock loop
            val lastUnlock = prefs.lastUnlockTimestamp
            val now = System.currentTimeMillis()
            if (now - lastUnlock < RECONCILIATION_UNLOCK_GRACE_MS) {
                Timber.i(
                    "CommandWorker reconciliation: backend wants LOCKED but local is UNLOCKED. " +
                        "Skipping reconciliation because device was recently unlocked locally (grace period active)."
                )
                return
            }

            Timber.w(
                "CommandWorker reconciliation: DIVERGENCE  -  backend=%s but local=unlocked. " +
                    "Enforcing lock immediately.",
                backendLockStatus,
            )
            lockStateEnforcer.lock(
                context = context,
                reason = RECONCILIATION_LOCK_REASON,
                lockedBy = RECONCILIATION_ACTOR,
                revision = 0L
            )
        }
    }

    private suspend fun applyCommand(command: DeviceCommand?, deviceId: String) {
        if (command == null) {
            Timber.d("CommandWorker  -  no pending command")
            return
        }

        val cmdId = command.commandId
        if (!cmdId.isNullOrBlank()) {
            if (prefs.getProcessedCommandIds().contains(cmdId)) {
                Timber.w("CommandWorker: command %s already executed, ignoring to prevent replay", cmdId)
                repository.acknowledgeCommand(deviceId, cmdId)
                return
            }
        }

        val success = when (command) {
            is DeviceCommand.Lock -> {
                Timber.i("CommandWorker applying Lock from %s, revision=%d", command.issuedBy, command.revision)
                lockStateEnforcer.lock(
                    context = context,
                    reason = command.reason,
                    lockedBy = command.issuedBy,
                    revision = command.revision
                )
            }
            is DeviceCommand.Unlock -> {
                Timber.i("CommandWorker applying Unlock from %s, revision=%d", command.issuedBy, command.revision)
                lockStateEnforcer.unlock(
                    context = context,
                    revision = command.revision
                )
            }
            DeviceCommand.Wipe -> {
                Timber.w("CommandWorker received Wipe  -  deferred to wipe worker")
                return
            }
            DeviceCommand.HeartbeatAck -> {
                Timber.d("CommandWorker received HeartbeatAck")
                return
            }
        }

        if (success && !cmdId.isNullOrBlank()) {
            prefs.addProcessedCommandId(cmdId)
            // Persist-Before-ACK: State is already committed locally in the lockStateEnforcer.
            // We now attempt to acknowledge. If acknowledgement fails, we queue it for retry.
            repository.acknowledgeCommand(deviceId, cmdId)
                .onSuccess {
                    Timber.i("Command %s acknowledged successfully", cmdId)
                    prefs.removePendingAck(cmdId)
                }
                .onFailure { t ->
                    Timber.w(t, "Command ack failed, queuing for retry")
                    prefs.addPendingAck(cmdId)
                }
        }
    }

    private suspend fun drainPendingAcks(deviceId: String) {
        val now = System.currentTimeMillis()
        val pending = prefs.getPendingAcks().filter { now >= it.nextRetryTime }
        if (pending.isEmpty()) return
        Timber.i("CommandWorker: draining %d pending command acknowledgements", pending.size)

        for (ack in pending) {
            repository.acknowledgeCommand(deviceId, ack.commandId)
                .onSuccess {
                    Timber.i("CommandWorker: pending Command %s acknowledged successfully", ack.commandId)
                    prefs.removePendingAck(ack.commandId)
                }
                .onFailure { t ->
                    val nextAttempts = ack.attempts + 1
                    val delayMs = (30_000L * (1L shl minOf(nextAttempts, 10))).coerceAtMost(3600_000L)
                    val nextTime = System.currentTimeMillis() + delayMs
                    Timber.w(t, "CommandWorker: failed to acknowledge pending command %s, retrying in %d ms (attempt %d)", ack.commandId, delayMs, nextAttempts)
                    prefs.updatePendingAck(ack.copy(attempts = nextAttempts, nextRetryTime = nextTime))
                }
        }
    }

    private companion object {
        const val RECONCILIATION_LOCK_REASON = "Backend lock-state reconciliation"
        const val RECONCILIATION_ACTOR = "reconciliation"

        /** Grace period to delay auto-relock checks after local unlocks. */
        const val RECONCILIATION_UNLOCK_GRACE_MS = 5 * 60 * 1000L
    }
}
