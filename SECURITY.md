# Security policy

## Supported scope

This repository is a development and portfolio release. It is not a hosted device-management service and does not include production credentials, signing material, certificate pins, databases, enrollment tokens, or live device data.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting feature for this repository. Do not open a public issue containing credentials, device identifiers, enrollment payloads, or exploit details.

## Deployment requirements

Before any authorized deployment:

- Replace all example credentials and secrets.
- Generate new RS256 keys outside the repository.
- Store secrets in the deployment environment, not source control.
- Use HTTPS and configure production certificate pins.
- Restrict CORS to approved operator origins.
- Rotate any credential that has appeared in logs or test artifacts.
- Validate role, tenant, and device scope for every privileged action.
- Perform browser testing, penetration testing, and physical-device UAT.
- Keep a documented recovery process for managed test devices.

## Responsible use

Use the Android policy components only on devices that you own or are explicitly authorized to administer. Unauthorized locking, monitoring, or control of a device is outside the intended use of this project.

