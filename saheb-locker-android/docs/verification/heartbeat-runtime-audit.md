# Heartbeat Runtime and Admin Extras Key Audit

## 1. Heartbeat Foreground Service Audit

- **Persistence Model**: Persistent foreground service. It uses `START_STICKY` in `onStartCommand` and intercepts `onTaskRemoved` to trigger a restart, ensuring maximum uptime.
- **Foreground Service Type**: `dataSync`. Declared with `android:foregroundServiceType="dataSync"` in `AndroidManifest.xml` (line 166).
- **Required Permissions**:
  - `android.permission.FOREGROUND_SERVICE` (declared on line 10)
  - `android.permission.FOREGROUND_SERVICE_DATA_SYNC` (declared on line 11)
- **Call Timing of `startForeground()`**: Called immediately during `onCreate()` inside `startInForeground()` (line 101, 181-194). This complies with Android 14/15/16 foreground service limitations and prevents ANRs.
- **Continuity**: Runs continuously using a Coroutine loop with delay matching `BuildConfig.HEARTBEAT_INTERVAL_MS`.
- **Self-Stopping**: Does not stop itself unless cancelled via Hilt onDestroy.
- **WorkManager Overlap**: `CommandWorker` acts as a watchdog, scheduled to poll `/status` every 15 minutes. It runs alongside `HeartbeatService` and will recover the heartbeat loop if the service is terminated by OOM.
- **Exemptions**: As a Device Owner DPC app, it is exempt from background service launch restrictions.

---

## 2. Admin Extras Keys Mapping Audit Table

| Canonical key | QR producer | Android consumer | Storage key | Backend mapping | Required | Backward alias |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `backend_base_url` | template | parser / receiver | `backend_base_url` | `backend_base_url` | Yes | `server_url` |
| `enrollment_token` | template | parser / receiver | `enrollment_token` | `enrollment_token` | Yes | None |
| `tenant_id` | template | parser / receiver | `tenant_id` | `tenant_id` | No | None |
