# Saheb SecureLock Command

[![CI](https://github.com/awanafnan17/saheb-lancer/actions/workflows/ci.yml/badge.svg)](https://github.com/awanafnan17/saheb-lancer/actions/workflows/ci.yml)

Saheb SecureLock Command is an enterprise mobility management and device-finance control platform. It combines a responsive administration console, a security-focused API, and an Android Device Policy Controller for supervised device enrollment and policy enforcement.

The project demonstrates how I approach a difficult systems problem across three trust boundaries: an operator console, a backend command service, and a managed Android device.

> Development status: the source and automated test suites are ready for review. Physical-device UAT, production certificate pinning, browser QA, and live deployment are still pending. This repository does not claim a completed production rollout.

## What the system does

- Enrolls authorized Android devices into a managed fleet.
- Applies lock and unlock commands through Android device-owner policies.
- Tracks heartbeat, connectivity, compliance, and device state.
- Protects command execution with authentication, authorization, replay controls, and audit records.
- Supports finance-linked device control workflows and token-based operator actions.
- Provides administrative views for users, agents, devices, payments, wallets, settings, and activity.
- Preserves pending acknowledgements and reconciles device state after interrupted connectivity.

This software is intended only for devices that an organization owns or is explicitly authorized to manage.

## Architecture

```mermaid
flowchart LR
    Operator[Authorized operator] --> Admin[React admin console]
    Admin -->|JWT protected API| API[Express API]
    API --> DB[(MongoDB)]
    API --> Audit[Audit and command records]
    API -->|Signed command and heartbeat response| DPC[Android DPC client]
    DPC --> Policy[DevicePolicyManager]
    DPC --> Queue[Offline ACK queue]
    Queue -->|Retry and reconcile| API
```

## Repository structure

| Component | Purpose | Main stack |
| --- | --- | --- |
| `emm-admin-panel-v2` | Operator dashboard and fleet workflows | React 19, Vite, React Router, Axios, Recharts, Leaflet |
| `emm-backend` | Authentication, fleet state, commands, payments, audit records | Node.js 20, Express, MongoDB, Mongoose, Socket.IO, JWT |
| `saheb-locker-android` | Supervised Android enrollment and policy enforcement | Kotlin, Android SDK, DevicePolicyManager, WorkManager, Hilt, Retrofit, Moshi |

## Engineering highlights

### Command integrity

The backend and Android client validate command identity, target device, supported command type, and authorization scope. Processed command IDs are retained to prevent replay. Device acknowledgements are queued when the network is unavailable and retried with backoff.

### Offline policy enforcement

The Android client evaluates missed heartbeat thresholds locally. It includes a post-enrollment safeguard, time-tampering handling, unlock grace periods, and reconciliation logic for recovery after connectivity returns.

### Security boundaries

- RS256 access and refresh tokens.
- Role and scope checks on privileged routes.
- Rate limits on authentication and command channels.
- HMAC verification for device heartbeats.
- Transactional wallet and payment updates.
- Release builds reject missing backend configuration and signing credentials.
- Cleartext traffic is disabled for release builds.
- Certificate pinning is designed into the client, but production pins must be supplied before release.

### Reliability work

- Boot and reboot recovery receivers.
- Persistent device state and pending acknowledgement storage.
- Duplicate-submit protection in the admin console.
- Soft deletion and audit history for administrative records.
- Controlled lock reconciliation after manual unlock windows.

## Verified automated checks

The project history records the following passing suites:

| Component | Result |
| --- | ---: |
| Backend Jest tests | 58 passed |
| Admin console Vitest tests | 75 passed |
| Android JVM tests | 22 passed |

The Android tests cover offline lock thresholds, unlock grace periods, command replay protection, pending acknowledgement serialization, heartbeat command parsing, provisioning validation, and network security configuration.

Automated tests do not replace physical-device UAT. Device-owner enrollment, kiosk behavior, OEM battery restrictions, SIM events, and production TLS pinning must be validated on the intended hardware before deployment.

## Local setup

### Requirements

- Node.js 20 or newer
- npm
- MongoDB
- Java 17
- Android Studio with Android SDK 36 for the Android client

### 1. Backend API

```bash
cd emm-backend
cp .env.example .env
npm ci
npm run generate-keys
node scripts/seedAdmin.js
npm test
npm run dev
```

Replace every placeholder in `.env` before starting a shared or production environment. Never commit `.env` or generated signing keys.

### 2. Admin console

```bash
cd emm-admin-panel-v2
cp .env.example .env
npm ci
npm test
npm run dev
```

The default local route is `http://localhost:5173/admin/`.

### 3. Android client

```bash
cd saheb-locker-android
cp gradle.properties.example gradle.properties
./gradlew testDebugUnitTest
./gradlew assembleDebug
```

Set `SAHEB_BACKEND_URL` to an authorized test environment. Release builds also require a private signing keystore and its credentials. Those files are intentionally excluded from this repository.

## Provisioning and device safety

Android device-owner provisioning can change device behavior substantially. Test only on an organization-owned device that can be safely reset.

Before provisioning:

1. Deploy the API over HTTPS.
2. Replace all sample credentials and tokens.
3. Configure the production signing certificate and certificate pins.
4. Build and host the authorized Android package.
5. Generate a fresh one-time enrollment token.
6. Update the provisioning payload with the package URL and signing-certificate checksum.
7. Complete a factory-reset test-device enrollment.

The template is available at `saheb-locker-android/provisioning/qr-payload.template.json`.

## Current limitations

- Physical Android UAT has not been completed across target OEM devices.
- Production certificate pins are not included.
- No public production backend is bundled or linked.
- Live browser QA and deployment verification remain pending.
- Device-owner provisioning normally requires a factory-reset or dedicated test device.

## Security and responsible use

Do not deploy this project against devices without the owner organization's explicit authorization. Do not commit database files, `.env` files, private keys, keystores, one-time enrollment tokens, production QR codes, or device logs.

See [SECURITY.md](SECURITY.md) for reporting and deployment guidance.

## Author

Built by [Afnan Mehmood Awan](https://github.com/awanafnan17) as an end-to-end systems engineering project spanning web administration, backend security, offline workflows, and Android enterprise policy control.

