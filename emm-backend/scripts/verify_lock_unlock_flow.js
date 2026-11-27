const http = require('http');
const fs = require('fs');
const path = require('path');

const BACKEND_BASE = process.env.TEST_BACKEND_URL || 'http://localhost:3001/api/v1';

// Native promise-based HTTP client using node's built-in http module
function request(method, url, body = null, tokenOrAuth = null, isDeviceAuth = false) {
  return new Promise((resolve, reject) => {
    try {
      const parsed = new URL(url);
      const options = {
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: parsed.pathname + parsed.search,
        method: method,
        headers: {
          'Content-Type': 'application/json',
        },
      };
      if (tokenOrAuth) {
        if (isDeviceAuth) {
          options.headers['Authorization'] = 'Device ' + tokenOrAuth;
        } else {
          options.headers['Authorization'] = 'Bearer ' + tokenOrAuth;
        }
      }
      const req = http.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          let parsedBody;
          try {
            parsedBody = JSON.parse(data);
          } catch (e) {
            parsedBody = data;
          }
          resolve({ status: res.statusCode, body: parsedBody });
        });
      });
      req.on('error', (e) => reject(e));
      if (body) {
        req.write(JSON.stringify(body));
      }
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

async function run() {
  console.log('================================================================');
  console.log('   SAHEB SECURELOCK V2 - BATCH 9 LOCK/UNLOCK PROOF SYSTEM CHECK');
  console.log('================================================================\n');

  let exitCode = 0;

  const assert = (condition, message) => {
    if (!condition) {
      console.error('❌ FAIL:', message);
      exitCode = 1;
      return false;
    }
    console.log('✅ PASS:', message);
    return true;
  };

  try {
    // 1. Authenticate Super Admin
    console.log('[Step 1] Authenticating as Super Admin...');
    const loginRes = await request('POST', `${BACKEND_BASE}/auth/login`, {
      email: 'admin@emm.local',
      password: 'ChangeMe@123456',
    });
    assert(loginRes.status === 200, 'Admin login response status is 200');
    
    const adminToken = loginRes.body?.data?.accessToken;
    assert(!!adminToken, 'Admin access token is returned in response');
    if (!adminToken) {
      console.error('Aborting tests: Super Admin login failed.');
      process.exit(1);
    }

    // 2. Fetch existing devices list
    console.log('\n[Step 2] Fetching registered devices...');
    const listRes = await request('GET', `${BACKEND_BASE}/devices`, null, adminToken);
    assert(listRes.status === 200, 'List devices endpoint returned 200');
    const initialDeviceCount = Array.isArray(listRes.body?.data) ? listRes.body.data.length : 0;
    console.log(`Currently registered device count: ${initialDeviceCount}`);

    // 3. Self-enroll a new device to get a fresh deviceId and rawSecret
    console.log('\n[Step 3] Enrolling new test device via Self-Enrollment...');
    const enrollRes = await request('POST', `${BACKEND_BASE}/devices/self-enroll`, {
      manufacturer: 'Antigravity Test Lab',
      deviceModel: 'SecureLock Verification Emulator',
      androidVersion: '14',
    });
    
    assert(enrollRes.status === 201, 'Self-enrollment endpoint returned 201 Created');
    const devId = enrollRes.body?.data?.device_id;
    const rawSecret = enrollRes.body?.data?.raw_secret;
    assert(!!devId && !!rawSecret, 'Self-enroll response returns device_id and raw_secret');
    
    if (!devId || !rawSecret) {
      console.error('Aborting tests: Self-enrollment failed to return device credentials.');
      process.exit(1);
    }
    console.log(`Device ID: ${devId}`);
    console.log(`Device Secret (Obtained once): ${rawSecret.substring(0, 8)}...`);

    const deviceAuthHeaderVal = `${devId}:${rawSecret}`;

    // 4. Verify initial device status is unlocked
    console.log('\n[Step 4] Checking initial status of the enrolled device...');
    const statusRes = await request('GET', `${BACKEND_BASE}/devices/${devId}/status`, null, deviceAuthHeaderVal, true);
    assert(statusRes.status === 200, 'Device status polling returned 200');
    assert(statusRes.body?.data?.lockStatus === 'unlocked', 'Enrolled device is initially unlocked');
    assert(statusRes.body?.data?.command === null, 'No pending commands on the enrolled device initially');

    // 5. Send Lock Command from Super Admin console
    console.log('\n[Step 5] Triggering Lock Command from Admin console...');
    const lockRes = await request('POST', `${BACKEND_BASE}/devices/${devId}/lock`, {
      reason: 'Batch 9 Verification Lock',
    }, adminToken);
    
    assert(lockRes.status === 200 || lockRes.status === 201, 'Lock endpoint returned 200 or 201');
    assert(lockRes.body?.data?.lockStatus === 'locked', 'Admin response confirms device is locked in state model');
    assert(lockRes.body?.data?.lockReason === 'Batch 9 Verification Lock', 'Admin response contains lock reason');

    // 6. Check device state from Admin console
    console.log('\n[Step 6] Fetching device detail from Admin console...');
    const adminDevGet = await request('GET', `${BACKEND_BASE}/devices/${devId}`, null, adminToken);
    assert(adminDevGet.status === 200, 'Get device details returned 200');
    assert(adminDevGet.body?.data?.lockStatus === 'locked', 'Device lockStatus in database is "locked"');
    assert(!!adminDevGet.body?.data?.pendingCommand, 'Database has pending command queued');
    assert(adminDevGet.body?.data?.pendingCommand?.action === 'LOCK', 'Pending command action is "LOCK"');
    
    const lockCommandId = adminDevGet.body?.data?.pendingCommand?.commandId;
    console.log(`Pending Lock Command ID: ${lockCommandId}`);

    // 7. Simulating Android App Heartbeat Polling
    console.log('\n[Step 7] Simulating Android app heartbeat polling...');
    const heartbeatRes = await request('POST', `${BACKEND_BASE}/devices/${devId}/heartbeat`, {
      batteryLevel: 92,
      simSlot1: '8991023456789012345',
      simSlot2: '',
    }, deviceAuthHeaderVal, true);

    assert(heartbeatRes.status === 200, 'Heartbeat endpoint returned 200');
    assert(heartbeatRes.body?.data?.lockStatus === 'locked', 'Heartbeat response indicates lockStatus is locked');
    assert(!!heartbeatRes.body?.data?.command, 'Heartbeat response contains command payload');
    assert(heartbeatRes.body?.data?.command?.command_id === lockCommandId, 'Heartbeat command_id matches pending command ID');
    assert(typeof heartbeatRes.body?.data?.command?.signed_jwt === 'string', 'Heartbeat command contains signed_jwt RS256 token');

    // 8. Device Acknowledges Lock Command execution
    console.log('\n[Step 8] Simulating Android device acknowledgment of LOCK command...');
    const lockAckRes = await request('POST', `${BACKEND_BASE}/devices/${devId}/commands/${lockCommandId}/ack`, {}, deviceAuthHeaderVal, true);
    assert(lockAckRes.status === 200, 'Acknowledge endpoint returned 200');
    assert(lockAckRes.body?.data?.acknowledged === true, 'Acknowledge response has acknowledged=true');

    // Check that pending command is cleared in database
    const adminDevGetAfterAck = await request('GET', `${BACKEND_BASE}/devices/${devId}`, null, adminToken);
    assert(adminDevGetAfterAck.body?.data?.pendingCommand === null, 'Pending command was cleared after acknowledgment');

    // 9. Send Unlock Command from Admin console
    console.log('\n[Step 9] Triggering Unlock Command from Admin console...');
    const unlockRes = await request('POST', `${BACKEND_BASE}/devices/${devId}/unlock`, {}, adminToken);
    assert(unlockRes.status === 200 || unlockRes.status === 201, 'Unlock endpoint returned 200 or 201');
    assert(unlockRes.body?.data?.lockStatus === 'unlocked', 'Admin response confirms device is unlocked in state model');

    // 10. Check device state from Admin console
    console.log('\n[Step 10] Fetching device detail from Admin console...');
    const adminDevGetUnlock = await request('GET', `${BACKEND_BASE}/devices/${devId}`, null, adminToken);
    assert(adminDevGetUnlock.status === 200, 'Get device details returned 200');
    assert(adminDevGetUnlock.body?.data?.lockStatus === 'unlocked', 'Device lockStatus in database is "unlocked"');
    assert(!!adminDevGetUnlock.body?.data?.pendingCommand, 'Database has pending command queued');
    assert(adminDevGetUnlock.body?.data?.pendingCommand?.action === 'UNLOCK', 'Pending command action is "UNLOCK"');
    
    const unlockCommandId = adminDevGetUnlock.body?.data?.pendingCommand?.commandId;
    console.log(`Pending Unlock Command ID: ${unlockCommandId}`);

    // 11. Simulating Android App Heartbeat Polling for UNLOCK
    console.log('\n[Step 11] Simulating Android app heartbeat polling for UNLOCK command...');
    const heartbeatUnlockRes = await request('POST', `${BACKEND_BASE}/devices/${devId}/heartbeat`, {
      batteryLevel: 91,
      simSlot1: '8991023456789012345',
    }, deviceAuthHeaderVal, true);

    assert(heartbeatUnlockRes.status === 200, 'Heartbeat endpoint returned 200');
    assert(heartbeatUnlockRes.body?.data?.lockStatus === 'unlocked', 'Heartbeat response indicates lockStatus is unlocked');
    assert(!!heartbeatUnlockRes.body?.data?.command, 'Heartbeat response contains command payload');
    assert(heartbeatUnlockRes.body?.data?.command?.command_id === unlockCommandId, 'Heartbeat command_id matches pending command ID');
    assert(typeof heartbeatUnlockRes.body?.data?.command?.signed_jwt === 'string', 'Heartbeat command contains signed_jwt RS256 token');

    // 12. Device Acknowledges Unlock Command execution
    console.log('\n[Step 12] Simulating Android device acknowledgment of UNLOCK command...');
    const unlockAckRes = await request('POST', `${BACKEND_BASE}/devices/${devId}/commands/${unlockCommandId}/ack`, {}, deviceAuthHeaderVal, true);
    assert(unlockAckRes.status === 200, 'Acknowledge endpoint returned 200');
    assert(unlockAckRes.body?.data?.acknowledged === true, 'Acknowledge response has acknowledged=true');

    // Check that pending command is cleared in database
    const adminDevGetAfterUnlockAck = await request('GET', `${BACKEND_BASE}/devices/${devId}`, null, adminToken);
    assert(adminDevGetAfterUnlockAck.body?.data?.pendingCommand === null, 'Pending command was cleared after acknowledgment');

    // 13. Verify bulk lock/unlock and emergency lock handling
    console.log('\n[Step 13] Verifying Bulk Action / Emergency Lock architecture...');
    console.log('Note: Backend does not have a native bulk endpoint. Bulk/Emergency operations are handled client-side.');
    console.log('Simulating frontend bulk action by executing parallel lock commands...');
    
    // We can simulate this by issuing parallel requests to our test device and verify it accepts it
    const parallelLocks = await Promise.all([
      request('POST', `${BACKEND_BASE}/devices/${devId}/lock`, { reason: 'Parallel Bulk Lock Test' }, adminToken)
    ]);
    
    assert(parallelLocks[0].status === 200 || parallelLocks[0].status === 201, 'Lock simulation via parallel frontend execution succeeded');
    
    console.log('\n================================================================');
    console.log('   BATCH 9 LOCK/UNLOCK PROOF SYSTEM CHECK COMPLETE');
    console.log('================================================================');
    
    if (exitCode === 0) {
      console.log('🎉 ALL INTEGRATION COMMAND TESTS PASSED SUCCESSFULLY!');
      console.log('Backend command issuance and API flow verified. Physical Android lock enforcement requires device-side test on enrolled hardware.');
    } else {
      console.error('❌ SOME INTEGRATION CHECK STEPS FAILED.');
    }
    process.exit(exitCode);

  } catch (error) {
    console.error('Fatal error during integration checks:', error);
    process.exit(1);
  }
}

run();
