# AVD Configuration — Saheb_Android16_API36

## System Image

| Field | Value |
|---|---|
| Package ID | `system-images;android-36;google_apis_playstore;x86_64` |
| Installed Version | 7 |
| Channel | Stable (0) |
| ABI | x86_64 |
| Tag | google_apis_playstore |
| Installation Path | `system-images\android-36\google_apis_playstore\x86_64\` |

## AVD Details

| Field | Value |
|---|---|
| AVD Name | Saheb_Android16_API36 |
| Device Profile | pixel_6 (Pixel 6) |
| API Level | 36 (Android 16) |
| ABI | x86_64 |
| RAM | 4 GB |
| Data Partition | 2 GB |
| SD Card | 512 MB |
| GPU | Enabled (auto mode) |
| Play Store | Enabled (Google Play image) |
| Screen | 1080x2400 @ 420 dpi |
| Back Camera | Emulated |
| Front Camera | None |
| Network | Full speed, no latency |
| Cold Boot | Available |
| Quick Boot Snapshot | Must be disabled for provisioning tests |

## Config File

Path: `C:\Users\Afnan Awan\.android\avd\Saheb_Android16_API36.avd\config.ini`

Key lines verified:
```
image.sysdir.1=system-images\android-36\google_apis_playstore\x86_64\
abi.type=x86_64
hw.device.name=pixel_6
tag.id=google_apis_playstore
PlayStore.enabled=yes
hw.gpu.enabled=yes
hw.ramSize=4G
```
