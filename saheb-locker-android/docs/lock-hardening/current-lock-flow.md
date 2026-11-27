# Lock Flow Audit Report (Existing Implementation)

This report details the baseline audit of the lock-state and kiosk-mode enforcement flows in Saheb Locker.

---

## 1. Storage and Persistence

- **State Storage Location**: Encrypted `SharedPreferences` via `SecurePreferenceStore` under the key `KEY_LOCK_STATE` (serialized JSON).
- **Process Death**: Survives (reloads from persistent store during `Application.onCreate()`).
- **Reboot**: Survives (reloads and re-enforces from store on `BOOT_COMPLETED` inside `BootReceiver`).
- **App Update**: Survives (reloads and re-enforces on `MY_PACKAGE_REPLACED`).

---

## 2. Kiosk UI and LockTask Boundaries

- **LockedScreenActivity Opening Triggers**:
  - `LockerApplication.onCreate()` if persistent `state.isLocked` is true.
  - `BootReceiver` and `SimChangeReceiver` if persistent `state.isLocked` is true.
  - `HeartbeatService` and `CommandWorker` upon receiving a `LOCK` command or a diverged status reconciliation.
  - `EnrollmentActivity` if the device is registered as locked.
- **LockedScreenActivity Closing Triggers**:
  - Finishes itself if `state.isLocked == false`.
- **startLockTask Calls**:
  - Triggered in `LockedScreenActivity.onResume()` and `onWindowFocusChanged()`.
- **stopLockTask Calls**:
  - Triggered in `LockedScreenActivity` when finishing after `state.isLocked` becomes false.

---

## 3. Network Failure & Error Handling

- **Server Unreachable / Timeout**: Logs failure, retries later, and preserves local persistent state.
- **Empty / Missing Backend Status**: If `backendLockStatus` is null, reconciliation is skipped. If it is returned as `unlocked` (due to command execution latency on the backend), the local DPC immediately triggers an unlock, which causes the spontaneous-unlock bug.
- **Enrollment Authentication Expired**: Handled as an API failure; local state is preserved.
- **Duplicate Commands**: Checked against a rolling list of processed command IDs (`getProcessedCommandIds()`). If present, the command is ignored and acknowledged idempotently.
- **Stale Commands**: No sequence or revision checks are performed; the system relies solely on command ID tracking.
