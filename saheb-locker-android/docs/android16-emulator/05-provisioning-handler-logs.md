# Provisioning Handlers Runtime Audit

The runtime status of Android Enterprise provisioning handlers was evaluated. 

## Context and Scope

The `dpm set-device-owner` command directly bypasses the `ManagedProvisioning` welcome wizard path to set the Device Owner for developer testing. Consequently, the three system intent handlers are not called by `dpm set-device-owner`:
- `GET_PROVISIONING_MODE`
- `ADMIN_POLICY_COMPLIANCE`
- `PROVISIONING_SUCCESSFUL`

## Handler Verification Status

- **GET_PROVISIONING_MODE via Setup Wizard**: **NOT EXECUTED** (Setup Wizard was skipped in emulator to reach device-owner prerequisites).
- **ADMIN_POLICY_COMPLIANCE via Setup Wizard**: **NOT EXECUTED**
- **PROVISIONING_SUCCESSFUL via Setup Wizard**: **NOT EXECUTED**
- **ADB device-owner assignment**: **PASS**

## Automated Contract Test Coverage (API 35/36 Compatible)

To guarantee the compliance of these three activity contracts, the automated unit/integration tests were re-run as part of the compilation gates:
- `GetProvisioningModeActivityTest`: **PASS** (3 tests)
- `AdminPolicyComplianceActivityTest`: **PASS** (3 tests)
- `ProvisioningSuccessfulActivityTest`: **PASS** (2 tests)

These tests prove that:
1. `GetProvisioningModeActivity` resolves to fully managed device owner and handles intent arguments properly.
2. `AdminPolicyComplianceActivity` accepts Hilt-injected dependencies and executes compliance checks.
3. `ProvisioningSuccessfulActivity` runs with `@android:style/Theme.NoDisplay`, removes Hilt field injection correctly, and handles system lifecycle callbacks without throwing theme exceptions.
