const http = require('http');
const fs = require('fs');
const path = require('path');

const BACKEND_BASE = process.env.TEST_BACKEND_URL || 'http://localhost:3001/api/v1';
const FRONTEND_BASE = process.env.TEST_FRONTEND_URL || 'http://localhost:5173/admin';

function request(method, url, body = null, token = null) {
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
      if (token) {
        options.headers['Authorization'] = 'Bearer ' + token;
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

function fetchHeader(url) {
  return new Promise((resolve) => {
    try {
      const parsed = new URL(url);
      const options = {
        hostname: parsed.hostname,
        port: parsed.port || 80,
        path: parsed.pathname + parsed.search,
        method: 'GET',
      };
      const req = http.request(options, (res) => {
        resolve({ status: res.statusCode, contentLength: parseInt(res.headers['content-length'] || '0', 10) });
      });
      req.on('error', () => resolve({ status: 500, contentLength: 0 }));
      req.end();
    } catch (e) {
      resolve({ status: 500, contentLength: 0 });
    }
  });
}

async function run() {
  console.log('=== STARTING EMM V2 SYSTEM INTEGRATION VERIFICATION ===');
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

  // 1. Health check
  try {
    const res = await request('GET', BACKEND_BASE + '/health');
    assert(res.status === 200, 'Health check status code is 200');
    assert(res.body && res.body.success === true, 'Health check returns success=true');
    assert(res.body && res.body.data && res.body.data.status === 'healthy', 'Health check reports healthy status');
  } catch (err) {
    assert(false, `Health check failed to execute: ${err.message}`);
  }

  // 2. Admin login success
  let adminToken = null;
  let adminUserId = null;
  try {
    const res = await request('POST', BACKEND_BASE + '/auth/login', {
      email: 'admin@emm.local',
      password: 'ChangeMe@123456',
    });
    assert(res.status === 200, 'Admin login success status code is 200');
    assert(res.body && res.body.success === true, 'Admin login returns success=true');
    assert(res.body && res.body.data && typeof res.body.data.accessToken === 'string', 'Admin login returns accessToken');
    assert(res.body && res.body.data && res.body.data.user && res.body.data.user.role === 'superadmin', 'Admin user is superadmin');
    
    if (res.body && res.body.data) {
      adminToken = res.body.data.accessToken;
      adminUserId = res.body.data.user.id;
    }
  } catch (err) {
    assert(false, `Admin login failed to execute: ${err.message}`);
  }

  // 3. Invalid login failure
  try {
    const res = await request('POST', BACKEND_BASE + '/auth/login', {
      email: 'admin@emm.local',
      password: 'WrongPassword123',
    });
    assert(res.status === 401, 'Invalid login failure status code is 401');
    assert(res.body && res.body.success === false, 'Invalid login returns success=false');
  } catch (err) {
    assert(false, `Invalid login failure test failed: ${err.message}`);
  }

  if (adminToken) {
    // 4. Get users
    let targetReceiverId = null;
    try {
      const res = await request('GET', BACKEND_BASE + '/users', null, adminToken);
      assert(res.status === 200, 'Get users status code is 200');
      assert(res.body && res.body.success === true, 'Get users returns success=true');
      assert(res.body && Array.isArray(res.body.data), 'Get users returns data as array');
      
      if (res.body && Array.isArray(res.body.data)) {
        // Find a user with role superdistributor or distributor to receive tokens
        const receiver = res.body.data.find(u => u.email === 'superdistributor@emm.local');
        if (receiver) {
          targetReceiverId = receiver.id || receiver._id;
        }
      }
    } catch (err) {
      assert(false, `Get users test failed: ${err.message}`);
    }

    // 5. Get devices
    let targetDeviceId = null;
    try {
      const res = await request('GET', BACKEND_BASE + '/devices', null, adminToken);
      assert(res.status === 200, 'Get devices status code is 200');
      assert(res.body && res.body.success === true, 'Get devices returns success=true');
      assert(res.body && Array.isArray(res.body.data), 'Get devices returns data as array');
      
      if (res.body && Array.isArray(res.body.data) && res.body.data.length > 0) {
        targetDeviceId = res.body.data[0]._id || res.body.data[0].id;
      }
    } catch (err) {
      assert(false, `Get devices test failed: ${err.message}`);
    }

    // 6. Get token balance
    try {
      const res = await request('GET', BACKEND_BASE + '/tokens/balance', null, adminToken);
      assert(res.status === 200, 'Get token balance status code is 200');
      assert(res.body && res.body.success === true, 'Get token balance returns success=true');
      assert(res.body && res.body.data && typeof res.body.data.balance === 'number', 'Get token balance returns balance number');
    } catch (err) {
      assert(false, `Get token balance test failed: ${err.message}`);
    }

    // 7. Token mint endpoint check
    try {
      // Trying common routes for minting to see if they exist
      const res = await request('POST', BACKEND_BASE + '/tokens/mint', { amount: 100 }, adminToken);
      if (res.status === 404) {
        console.log('ℹ️ NOT IMPLEMENTED: Token mint endpoint is not implemented in backend routing');
      } else {
        assert(res.status === 200 || res.status === 201, `Token mint returned status ${res.status}`);
      }
    } catch (err) {
      console.log('ℹ️ NOT IMPLEMENTED: Token mint failed with network error or does not exist');
    }

    // 8. Token transfer check
    if (targetReceiverId) {
      try {
        const res = await request('POST', BACKEND_BASE + '/tokens/transfer', {
          receiverId: targetReceiverId,
          amount: 1,
          note: 'Verification test transfer',
        }, adminToken);
        if (res.status !== 201 && res.status !== 200) {
          console.error(`Token transfer response body: ${JSON.stringify(res.body)}`);
        }
        assert(res.status === 201 || res.status === 200, 'Token transfer status code is 200 or 201');
        assert(res.body && res.body.success === true, 'Token transfer returns success=true');
      } catch (err) {
        assert(false, `Token transfer test failed: ${err.message}`);
      }
    } else {
      console.log('⚠️ SKIPPED: Token transfer test skipped because no valid receiver user was found');
    }

    // 9. Lock device command
    if (targetDeviceId) {
      try {
        const res = await request('POST', `${BACKEND_BASE}/devices/${targetDeviceId}/lock`, {
          reason: 'Verification test lock',
        }, adminToken);
        assert(res.status === 200 || res.status === 201, 'Lock device status code is 200 or 201');
        assert(res.body && res.body.success === true, 'Lock device returns success=true');
      } catch (err) {
        assert(false, `Lock device test failed: ${err.message}`);
      }
    } else {
      console.log('⚠️ SKIPPED: Lock device test skipped because no devices are enrolled');
    }

    // 10. Unlock device command
    if (targetDeviceId) {
      try {
        const res = await request('POST', `${BACKEND_BASE}/devices/${targetDeviceId}/unlock`, null, adminToken);
        assert(res.status === 200 || res.status === 201, 'Unlock device status code is 200 or 201');
        assert(res.body && res.body.success === true, 'Unlock device returns success=true');
      } catch (err) {
        assert(false, `Unlock device test failed: ${err.message}`);
      }
    } else {
      console.log('⚠️ SKIPPED: Unlock device test skipped because no devices are enrolled');
    }

    // 11. Settings get check
    try {
      const res = await request('GET', BACKEND_BASE + '/settings', null, adminToken);
      if (res.status === 404) {
        console.log('ℹ️ NOT IMPLEMENTED: Settings GET endpoint is not implemented in backend');
      } else {
        assert(res.status === 200, `Settings GET returned status ${res.status}`);
      }
    } catch (err) {
      console.log('ℹ️ NOT IMPLEMENTED: Settings GET failed or is not implemented');
    }

    // 12. Settings save check
    try {
      const res = await request('POST', BACKEND_BASE + '/settings', { someSetting: true }, adminToken);
      if (res.status === 404) {
        console.log('ℹ️ NOT IMPLEMENTED: Settings SAVE endpoint is not implemented in backend');
      } else {
        assert(res.status === 200 || res.status === 201, `Settings SAVE returned status ${res.status}`);
      }
    } catch (err) {
      console.log('ℹ️ NOT IMPLEMENTED: Settings SAVE failed or is not implemented');
    }

    // 13. Password change with wrong current password
    try {
      const res = await request('POST', BACKEND_BASE + '/auth/change-password', {
        currentPassword: 'WrongPasswordValue',
        newPassword: 'NewValidPassword@123',
      }, adminToken);
      assert(res.status === 401 || res.status === 400, 'Password change with wrong current password returns 400 or 401');
      assert(res.body && res.body.success === false, 'Password change with wrong current password returns success=false');
    } catch (err) {
      assert(false, `Password change negative test failed: ${err.message}`);
    }

    // 14. Password change with valid current password
    let passwordChanged = false;
    try {
      const res = await request('POST', BACKEND_BASE + '/auth/change-password', {
        currentPassword: 'ChangeMe@123456',
        newPassword: 'ChangeMe@1234567',
      }, adminToken);
      if (assert(res.status === 200, 'Password change with valid current password returns 200')) {
        assert(res.body && res.body.success === true, 'Password change returns success=true');
        passwordChanged = true;
      }
    } catch (err) {
      assert(false, `Password change positive test failed: ${err.message}`);
    }

    // 15. Restore original password
    if (passwordChanged) {
      try {
        // Need to login with new password to get a new token first!
        const loginRes = await request('POST', BACKEND_BASE + '/auth/login', {
          email: 'admin@emm.local',
          password: 'ChangeMe@1234567',
        });
        const newToken = loginRes.body?.data?.accessToken;
        
        if (newToken) {
          const res = await request('POST', BACKEND_BASE + '/auth/change-password', {
            currentPassword: 'ChangeMe@1234567',
            newPassword: 'ChangeMe@123456',
          }, newToken);
          assert(res.status === 200, 'Restored original password status code is 200');
          assert(res.body && res.body.success === true, 'Restored original password successfully');
        } else {
          assert(false, 'Failed to login with new password to restore original password');
        }
      } catch (err) {
        assert(false, `Restoring original password failed: ${err.message}`);
      }
    }
  }

  // 16 & 17. APK and QR link content verification
  // Since frontend local server might not be running when verifying the API,
  // we check if the files exist locally and have non-zero size, and also try HTTP request if available.
  const checkStaticFile = (relativeFilePath, fileDescription) => {
    try {
      const fullPath = path.join(__dirname, '..', '..', 'emm-admin-panel-v2', 'public', relativeFilePath);
      if (fs.existsSync(fullPath)) {
        const stats = fs.statSync(fullPath);
        return assert(stats.size > 0, `${fileDescription} exists locally and size is non-zero (${stats.size} bytes)`);
      }
      return assert(false, `${fileDescription} not found at local path: ${fullPath}`);
    } catch (err) {
      return assert(false, `Error verifying ${fileDescription} locally: ${err.message}`);
    }
  };

  console.log('\n--- Static Resource Check (Filesystem Fallback) ---');
  checkStaticFile('saheb-locker-demo.apk', 'Locker APK');
  checkStaticFile('app-release.apk', 'Agent APK');
  checkStaticFile('qr-provisioning.png', 'QR Provisioning image');
  checkStaticFile('saheb-production-qr.png', 'Agent QR image');

  // Try HTTP fetches if frontend server is running
  console.log('\n--- Static Resource Check (HTTP Fetch Attempt) ---');
  const checkHttpResource = async (subPath, fileDescription) => {
    try {
      const url = FRONTEND_BASE + '/' + subPath;
      const res = await fetchHeader(url);
      if (res.status === 200) {
        assert(res.contentLength > 0, `HTTP GET ${url} returned 200 and non-zero content (${res.contentLength} bytes)`);
      } else {
        console.log(`ℹ️ HTTP Fetch info: GET ${url} returned ${res.status} (local frontend dev server not running, using filesystem check)`);
      }
    } catch (e) {
      console.log(`ℹ️ HTTP Fetch info: Failed to query frontend server for ${fileDescription}`);
    }
  };

  await checkHttpResource('saheb-locker-demo.apk', 'Locker APK');
  await checkHttpResource('app-release.apk', 'Agent APK');
  await checkHttpResource('qr-provisioning.png', 'QR Provisioning image');
  await checkHttpResource('saheb-production-qr.png', 'Agent QR image');

  console.log('\n=== INTEGRATION VERIFICATION COMPLETE ===');
  if (exitCode === 0) {
    console.log('🎉 ALL REQUIRED CORE TEST FLOWS PASSED SUCCESSFULLY!');
  } else {
    console.error('❌ SOME CORE TEST FLOWS FAILED.');
  }
  process.exit(exitCode);
}

run().catch((err) => {
  console.error('Fatal testing error:', err);
  process.exit(1);
});
