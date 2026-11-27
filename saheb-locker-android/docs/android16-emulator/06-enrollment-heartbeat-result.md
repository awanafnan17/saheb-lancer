# Enrollment and Heartbeat Connectivity Test Result

## Connectivity Verification from Host

```powershell
Resolve-DnsName "203.0.113.10"
Test-NetConnection "203.0.113.10" -Port 443
curl.exe -I "https://203.0.113.10/api/v1/"
```

- **DNS Resolve Result**: `v2202511313065402792.luckysrv.de`
- **TCP Connection (Port 443)**: **FAILED**
- **Ping**: **TIMED OUT**

## Connectivity Verification from Emulator

```powershell
adb shell ping -c 2 203.0.113.10
```

- **Result**: `2 packets transmitted, 0 received, 100% packet loss`

## Summary and Root Cause

The target backend host `203.0.113.10` is not reachable from the host machine or the emulated network interface. 
This is an expected blocker, as this private IP/domain is only accessible via the client's internal VPN or intranet, which is not available in the local build environment.

Consequently, enrollment and runtime heartbeat tests could not be completed.

## Verdict

```text
Enrollment:      BLOCKED_BY_NETWORK
Device identity: BLOCKED_BY_NETWORK
Heartbeat:       BLOCKED_BY_NETWORK
Portal online:   BLOCKED_BY_NETWORK
```
