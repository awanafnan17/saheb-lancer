# Setup Wizard QR Test — Android 16 Emulator

## Test Configuration

- AVD: Saheb_Android16_API36
- Mode: Headless (`-no-window -gpu swiftshader_indirect`)
- Android: 16 (SDK 36)
- Image: `system-images;android-36;google_apis_playstore;x86_64`

## Result

```text
ANDROID16_EMULATOR_QR: NOT SUPPORTED BY SELECTED IMAGE/CAMERA CONFIGURATION
```

## Reasoning

The emulator was launched in headless mode (`-no-window`) because the GUI mode 
crashed on the host due to GPU driver incompatibility (see `phase4-emulator-boot.txt`).

In headless mode:
- There is no visible screen to perform the 6-tap welcome gesture.
- The emulated camera cannot scan a physical QR code.
- No virtual camera source was configured for QR input.

Even with a GUI emulator, the standard Android emulator virtual camera does not 
natively support scanning a QR code from a host-side display or file without 
additional tooling (e.g., presenting a QR image via the VirtualScene camera).

## What This Test Does NOT Prove

- It does not prove the QR payload parsing works at runtime.
- It does not prove APK download/checksum/installation via ManagedProvisioning.
- It does not prove GET_PROVISIONING_MODE is called by the Setup Wizard.
- It does not prove the full provisioning contract.

## What Is Required For QR Validation

1. A GUI-mode emulator with VirtualScene camera configured to display the QR code, OR
2. A physical Android 16 device (the client's HMD device).

## Provisioning Handler Status

```text
GET_PROVISIONING_MODE via Setup Wizard:    NOT EXECUTED
ADMIN_POLICY_COMPLIANCE via Setup Wizard:  NOT EXECUTED
PROVISIONING_SUCCESSFUL via Setup Wizard:  NOT EXECUTED
```

These remain validated only by the API 35 Robolectric contract tests 
(see `docs/verification/raw/06-test-debug.txt`).
