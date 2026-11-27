# ADB Device-Owner Runtime Test Result

## Pre-Flight Status

- **Accounts**: 0 Google Accounts present.
- **Secondary Users**: None (User 0 is the only active user).
- **Existing Device Owner**: None (Type is -1).
- **Preconditions**: **PASS**

## Command Execution

```powershell
adb shell dpm set-device-owner "com.saheb.locker/com.saheb.locker.device.LockerDeviceAdminReceiver"
```

### Result Output
```text
Success: Device owner set to package com.saheb.locker/.device.LockerDeviceAdminReceiver
Active admin set to component com.saheb.locker/.device.LockerDeviceAdminReceiver
```

- **Exit Code**: `0`
- **Result Status**: **PASS**

## Post-Execution Verification

- `adb shell dpm list-owners`:
  ```text
  1 owner:
  User  0: admin=com.saheb.locker/.device.LockerDeviceAdminReceiver,DeviceOwner,Affiliated
  ```
- **Managed Profile Presence**: **Absent** (Only User 0 exists, no profile owner or work profile created).
