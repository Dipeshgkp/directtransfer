// Automated Test Script for DropBeam Secret Inbox & Admin Vault (D1234D & Y1234Y)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io } from '../client/node_modules/socket.io-client/build/esm/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_URL = 'http://localhost:3001';

function postJson(urlPath, payload) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(payload);
    const req = http.request(
      `${SERVER_URL}${urlPath}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
        },
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, data: JSON.parse(body) });
          } catch {
            resolve({ status: res.statusCode, raw: body });
          }
        });
      }
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function runAdminTests() {
  console.log('--- Starting Admin Vault & Drop Code Automated Tests ---');

  // Test 1: Submit note via REST with code D1234D
  console.log('[Test 1] Dropping message via REST (/api/admin/drop)...');
  const dropRes = await postJson('/api/admin/drop', {
    text: 'Urgent: Please print 3 copies of Thesis Final Draft (B&W double sided)',
    senderName: 'Roll 104 - Alex',
    code: 'D1234D',
  });
  console.log('Drop result:', dropRes);
  if (!dropRes.data.success || !dropRes.data.id) {
    throw new Error('Test 1 failed: Could not drop message');
  }
  const droppedId = dropRes.data.id;
  console.log('✓ Message successfully dropped to vault with ID:', droppedId);

  // Test 2: Unauthorized access to Vault without code or with wrong code
  console.log('[Test 2] Testing unauthorized access to /api/admin/vault...');
  const unauthRes = await postJson('/api/admin/vault', { authCode: 'WRONG1' });
  if (unauthRes.status !== 403 || unauthRes.data.success) {
    throw new Error('Test 2 failed: Vault allowed unauthorized access!');
  }
  console.log('✓ Unauthorized access correctly rejected with HTTP 403');

  // Test 3: Authorized access to Vault with Y1234Y
  console.log('[Test 3] Unlocking Vault with secret code Y1234Y...');
  const authRes = await postJson('/api/admin/vault', { authCode: 'Y1234Y' });
  if (!authRes.data.success || !Array.isArray(authRes.data.messages)) {
    throw new Error('Test 3 failed: Could not unlock vault');
  }
  const found = authRes.data.messages.find((m) => m.id === droppedId);
  if (!found || found.text !== 'Urgent: Please print 3 copies of Thesis Final Draft (B&W double sided)') {
    throw new Error('Test 3 failed: Dropped message not found in vault');
  }
  console.log('✓ Vault unlocked! Found message:', found.text);
  console.log('✓ Stored metadata includes senderName:', found.senderName);

  // Test 4: Socket.io submission with admin:drop-message
  console.log('[Test 4] Testing Socket.io drop (admin:drop-message)...');
  const socket = io(SERVER_URL, { transports: ['websocket', 'polling'] });
  await new Promise((resolve, reject) => {
    socket.on('connect', () => {
      socket.emit(
        'admin:drop-message',
        {
          text: 'Second note via socket: Pick up at 4:30 PM counter 2',
          senderName: 'Campus Courier',
          code: 'D1234D',
        },
        (res) => {
          if (!res || !res.success) return reject(new Error('Socket drop failed'));
          console.log('✓ Socket drop acknowledged:', res);
          resolve();
        }
      );
    });
    socket.on('connect_error', reject);
  });

  // Test 5: Verify disk persistence
  console.log('[Test 5] Verifying persistent JSON disk file...');
  const dataFilePath = path.resolve(__dirname, 'data/admin_messages.json');
  if (!fs.existsSync(dataFilePath)) {
    throw new Error('Test 5 failed: data/admin_messages.json does not exist on disk');
  }
  const fileContent = JSON.parse(fs.readFileSync(dataFilePath, 'utf-8'));
  console.log(`✓ admin_messages.json exists on disk with ${fileContent.length} messages`);

  // Test 6: Verify special code handling on join-room (prevents brute-force lockout)
  console.log('[Test 6] Verifying join-room intercept for D1234D and Y1234Y...');
  await new Promise((resolve, reject) => {
    socket.emit('join-room', { otp: 'D1234D' }, (res) => {
      if (res && res.error === 'DROP_CODE_TRIGGER') {
        console.log('✓ D1234D intercepted safely as DROP_CODE_TRIGGER');
      } else {
        return reject(new Error('D1234D was not intercepted as DROP_CODE_TRIGGER'));
      }

      socket.emit('join-room', { otp: 'Y1234Y' }, (res2) => {
        if (res2 && res2.error === 'VAULT_CODE_TRIGGER') {
          console.log('✓ Y1234Y intercepted safely as VAULT_CODE_TRIGGER');
          resolve();
        } else {
          reject(new Error('Y1234Y was not intercepted as VAULT_CODE_TRIGGER'));
        }
      });
    });
  });

  socket.disconnect();

  console.log('\n======================================================');
  console.log(' ALL ADMIN VAULT & INBOX DROP TESTS PASSED CLEANLY! ');
  console.log('======================================================\n');
}

runAdminTests().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
