# Release Candidate APK Forensic Audit — Saheb Locker

## APK Details

- **File**: `saheb-locker-v11-android16-emulator-rc1.apk`
- **Application ID**: `com.saheb.locker`
- **Version Code**: `11`
- **Version Name**: `11-ANDROID16-PROVISIONING`
- **Target SDK**: `35`
- **Compile SDK**: `36`
- **SHA-256 Checksum**: `51AE0863E51CB6FCF63CE7168FE28FB1AD3E1982A75E6610BEF4BD9DFDC7BEBF`

## Certificate Information

- **Signer DN**: `CN=Saheb Locker, OU=Mobile Engineering, O=Saheb Technologies, L=Islamabad, ST=ICT, C=PK`
- **SHA-256 Digest**: `8beb8dd8757d2fd5f48b47a363b811900029b8543e06b18fff05c6522b55e340`
- **SHA-1 Digest**: `0fd0e42951bfb2dfac66d1ec52b0b8dcb79bad99`
- **Verification Result**: **PASS** (Verified using v2 scheme)

## Merged Manifest Intent-Filters Verified

- **Device Admin Receiver**:
  - `com.saheb.locker.device.LockerDeviceAdminReceiver`
  - Action: `android.app.action.DEVICE_ADMIN_ENABLED`
  - Permission: `android.permission.BIND_DEVICE_ADMIN`
- **Get Provisioning Mode Activity**:
  - Action: `android.app.action.GET_PROVISIONING_MODE`
  - Category: `android.intent.category.DEFAULT`
- **Admin Policy Compliance Activity**:
  - Action: `android.app.action.ADMIN_POLICY_COMPLIANCE`
  - Category: `android.intent.category.DEFAULT`
- **Provisioning Successful Activity**:
  - Action: `android.app.action.PROVISIONING_SUCCESSFUL`
  - Category: `android.intent.category.DEFAULT`
  - Base Class: `android.app.Activity`
  - Theme: `@android:style/Theme.NoDisplay`
