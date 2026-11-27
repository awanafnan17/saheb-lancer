# Backend URL Configuration Audit Report

This report presents a forensic audit of the backend URL configurations parsed, persisted, and contacted by the Saheb Locker Android application.

---

## 1. URL Configuration Audit Matrix

| Configuration Source | Declared / Default Value | Priority | Environment | Effective Value | Status |
| :--- | :--- | :---: | :---: | :--- | :---: |
| **BuildConfig** | `BuildConfig.BACKEND_BASE_URL` | Medium | Compiled Default | `https://199.85.8.221/api/v1/` | **Current (aligned)** |
| **Release Gradle Env** | `-PSAHEB_BACKEND_URL` | High | Build time override | Supplied at build time (e.g. `https://199.85.8.221/api/v1/`) | **Current** |
| **QR Admin Extras** | `server_url` or `backend_base_url` | High | Onboarding Payload | Parsed dynamically from enrollment QR | **Current** |
| **SecurePreferenceStore** | `prefs.backendBaseUrl` | High | Stored Device State | Overrides defaults; matches QR payload | **Current** |
| **Enrollment Repository** | Dynamic (via Interceptor) | High | Runtime Network | `prefs.backendBaseUrl` or `BuildConfig.BACKEND_BASE_URL` | **Current** |
| **Heartbeat Repository** | Dynamic (via Interceptor) | High | Runtime Network | `prefs.backendBaseUrl` or `BuildConfig.BACKEND_BASE_URL` | **Current** |
| **Command Repository** | Dynamic (via Interceptor) | High | Runtime Network | `prefs.backendBaseUrl` or `BuildConfig.BACKEND_BASE_URL` | **Current** |
| **ACK Repository** | Dynamic (via Interceptor) | High | Runtime Network | `prefs.backendBaseUrl` or `BuildConfig.BACKEND_BASE_URL` | **Current** |

---

## 2. Configuration Alignment Verification

- **Alignment Rule**: The release APK, QR payload, enrollment repository, heartbeat repository, command repository, and ACK endpoints must all resolve to the same consistent HTTPS backend server base URL.
- **Stale Configuration Identified**: In the previous Android 16 RC compilation, the fallback was set to the staging IP `203.0.113.10`.
- **Corrected Configuration**: The new client server IP `199.85.8.221` is established as the primary fallback, and all build variables are aligned to compile and run against this host.
- **TLS Certificate Compliance**: In production release builds, raw IP addresses (e.g., `199.85.8.221`) are rejected unless a staging override is explicitly declared (`-PSTAGING_RELEASE=true`), guaranteeing that only validated TLS domains are used in production.
