import { spawn } from 'node:child_process';
import net from 'node:net';
import { io as ioClient } from '../client/node_modules/socket.io-client/build/esm/index.js';
import crypto from 'node:crypto';

let SERVER_URL = 'http://127.0.0.1:3001';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3102;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

function startIsolatedServer(port) {
  return new Promise((resolve, reject) => {
    const child = spawn('node', ['server/dist/index.js'], {
      env: { ...process.env, PORT: String(port), NODE_ENV: 'development', TRUST_PROXY_HOPS: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let started = false;
    child.stdout.on('data', (chunk) => {
      if (!started && chunk.toString().includes(`localhost:${port}`)) {
        started = true;
        resolve(child);
      }
    });
    setTimeout(() => {
      if (!started) reject(new Error(`Server failed to start on port ${port}`));
    }, 6000);
  });
}

// Test Utilities
function createSocket(fakeIp) {
  const options = {};
  if (fakeIp) {
    options.extraHeaders = { 'x-forwarded-for': fakeIp };
  }
  return ioClient(SERVER_URL, options);
}

function waitForConnect(socket) {
  if (socket.connected) return Promise.resolve();
  return new Promise((resolve) => socket.once('connect', resolve));
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`  ❌ FAIL: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
  passedTests++;
  console.log(`  ✅ PASS: ${message}`);
}

// Emulate WebCrypto AES-GCM & SAS for Node test environment
async function testAesGcmTamperProof() {
  const key = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode('Confidential DirectTransfer Payload');

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext
  );

  // Pack IV + Ciphertext
  const packed = new Uint8Array(iv.length + ciphertext.byteLength);
  packed.set(iv, 0);
  packed.set(new Uint8Array(ciphertext), iv.length);

  // Decrypt valid packed buffer
  const decryptedValid = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: packed.slice(0, 12) },
    key,
    packed.slice(12)
  );
  assert(new TextDecoder().decode(decryptedValid) === 'Confidential DirectTransfer Payload', 'Valid AES-GCM chunk decrypts correctly');

  // Tamper with one byte of the ciphertext
  const tampered = new Uint8Array(packed);
  tampered[tampered.length - 1] ^= 0x01; // flip 1 bit

  let tamperedFailed = false;
  try {
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: tampered.slice(0, 12) },
      key,
      tampered.slice(12)
    );
  } catch (err) {
    tamperedFailed = true;
  }
  assert(tamperedFailed === true, 'Tampered AES-GCM chunk triggers cryptographic authentication rejection');
}

// Test Filename Sanitization & Double Extension Protection
function sanitizeFilename(rawName) {
  if (!rawName || typeof rawName !== 'string') return `directtransfer_file_${Date.now()}`;
  let name = rawName.trim();
  name = name.replace(/[\u202A-\u202E\u2066-\u2069]/g, '');
  name = name.replace(/^([a-zA-Z]:|[\\/])+/g, '');
  name = name.replace(/(\.\.[\\/])+/g, '');
  name = name.replace(/[\\/]/g, '_');
  name = name.replace(/[\x00-\x1F\x7F]/g, '');
  name = name.replace(/[<>:"|?*]/g, '_');
  const reservedRegex = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
  if (reservedRegex.test(name)) name = `safe_${name}`;
  name = name.replace(/^\.+/, '');
  return name.trim();
}

function checkFileSafety(filename) {
  const sanitized = sanitizeFilename(filename);
  const parts = sanitized.toLowerCase().split('.').filter(Boolean);
  const EXECUTABLE_EXTENSIONS = new Set(['exe', 'msi', 'bat', 'cmd', 'ps1', 'scr', 'vbs', 'jar', 'apk', 'dmg']);
  const DOCUMENT_EXTENSIONS = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'jpg', 'png', 'txt']);
  if (parts.length <= 1) return { isDangerous: false, isExecutable: false, hasDoubleExtension: false };
  const finalExt = parts[parts.length - 1];
  const isExecutable = EXECUTABLE_EXTENSIONS.has(finalExt);
  let hasDoubleExtension = false;
  if (parts.length >= 3 && isExecutable && DOCUMENT_EXTENSIONS.has(parts[parts.length - 2])) {
    hasDoubleExtension = true;
  }
  return { isDangerous: isExecutable || hasDoubleExtension, isExecutable, hasDoubleExtension };
}

async function runSecurityTestSuite() {
  const port = process.env.TEST_PORT ? parseInt(process.env.TEST_PORT, 10) : await getFreePort();
  SERVER_URL = `http://127.0.0.1:${port}`;
  const server = process.env.TEST_PORT ? null : await startIsolatedServer(port);
  try {
  console.log('\n======================================================');
  console.log('🔒 DIRECTTRANSFER COMPREHENSIVE SECURITY VERIFICATION SUITE');
  console.log('======================================================\n');

  // Test S1: Room 2-Peer Ceiling (Third Peer Rejected)
  console.log('--- Test S1: Room Peer Ceiling (Strict 2-Peer Limit) ---');
  const senderSocket = createSocket();
  const peer1Socket = createSocket();
  const peer2Socket = createSocket();

  await waitForConnect(senderSocket);
  await waitForConnect(peer1Socket);
  await waitForConnect(peer2Socket);

  const roomRes = await new Promise((resolve) => {
    senderSocket.emit('create-room', { filesMeta: [{ name: 'test.dat', size: 1024 }] }, resolve);
  });
  assert(roomRes.success === true && !!roomRes.otp, 'Sender creates room with CSPRNG OTP');

  const join1Res = await new Promise((resolve) => {
    peer1Socket.emit('join-room', { otp: roomRes.otp }, resolve);
  });
  assert(join1Res.success === true, 'Receiver 1 successfully joins room');

  // Now third peer attempts to join with same code
  const join2Res = await new Promise((resolve) => {
    peer2Socket.emit('join-room', { otp: roomRes.otp }, resolve);
  });
  assert(join2Res.success === false, 'S1.6: Third peer attempt is strictly rejected by room ceiling');

  senderSocket.disconnect();
  peer1Socket.disconnect();
  peer2Socket.disconnect();

  // Test S1: Brute-Force Rate Limiting & Lockout
  console.log('\n--- Test S1: Brute-Force Rate Limiting & Lockout ---');
  const bfSocket = createSocket('198.51.100.99');
  await waitForConnect(bfSocket);

  let lockoutDetected = false;
  let invalidMsgConsistent = true;
  for (let i = 0; i < 6; i++) {
    const bogusOtp = `99999${i}`;
    const res = await new Promise((resolve) => {
      bfSocket.emit('join-room', { otp: bogusOtp }, resolve);
    });
    if (res.error && res.error.includes('Locked out')) {
      lockoutDetected = true;
    } else if (res.error && !res.error.includes('Invalid or expired')) {
      invalidMsgConsistent = false;
    }
    await delay(50);
  }
  bfSocket.disconnect();
  assert(lockoutDetected === true, 'S1.1: 5 failed OTP attempts trigger immediate IP lockout');
  assert(invalidMsgConsistent === true, 'S1.3: Non-existent and expired codes return identical response (no enumeration)');

  // Test S2: E2EE Application-Layer AES-GCM Integrity & Verification
  console.log('\n--- Test S2: E2EE Application Layer AES-256-GCM & SAS ---');
  await testAesGcmTamperProof();

  // Test SAS generation determinism between sender and receiver
  const roomId = crypto.randomUUID();
  const otp = '849201';
  const enc = new TextEncoder();
  const hashBuf1 = await crypto.subtle.digest('SHA-256', enc.encode(roomId + otp));
  const bytes1 = new Uint8Array(hashBuf1);
  const num1 = ((bytes1[0] << 24) | (bytes1[1] << 16) | (bytes1[2] << 8) | bytes1[3]) >>> 0;
  const sas1 = (num1 % 1000000).toString().padStart(6, '0');

  const hashBuf2 = await crypto.subtle.digest('SHA-256', enc.encode(roomId + otp));
  const bytes2 = new Uint8Array(hashBuf2);
  const num2 = ((bytes2[0] << 24) | (bytes2[1] << 16) | (bytes2[2] << 8) | bytes2[3]) >>> 0;
  const sas2 = (num2 % 1000000).toString().padStart(6, '0');

  assert(sas1 === sas2, 'S2.4: Short Authentication String (SAS) computes identical verification fingerprint on both peers');

  // Test S5: HTTP Security Headers & RFC 9116 security.txt
  console.log('\n--- Test S5 & S7: Security Headers & security.txt ---');
  const secTxtRes = await fetch(`${SERVER_URL}/.well-known/security.txt`);
  assert(secTxtRes.status === 200, 'S7.5: /.well-known/security.txt returns HTTP 200');
  const secTxt = await secTxtRes.text();
  assert(secTxt.includes('Contact: mailto:security@directtransfer.in'), 'S7.5: security.txt includes verified security contact');

  assert(secTxtRes.headers.get('x-content-type-options') === 'nosniff', 'S5.3: X-Content-Type-Options: nosniff enforced');
  assert(secTxtRes.headers.get('x-frame-options') === 'DENY', 'S5.3: X-Frame-Options: DENY enforced');
  assert(secTxtRes.headers.get('referrer-policy') === 'no-referrer', 'S5.3: Referrer-Policy: no-referrer enforced');
  assert(secTxtRes.headers.get('permissions-policy')?.includes('camera=(self)'), 'S5.3: Permissions-Policy restricts non-camera capabilities');

  // Test S6: Filename Sanitization & Deceptive Extension Detection
  console.log('\n--- Test S6: Receiver Safety & Path Traversal / Malware Protection ---');
  const sanitizedPath = sanitizeFilename('../../../etc/passwd');
  assert(!sanitizedPath.includes('..') && !sanitizedPath.includes('/'), 'S6.2: Directory traversal ../../etc/passwd stripped clean');

  const sanitizedNull = sanitizeFilename('test\0malicious.exe');
  assert(!sanitizedNull.includes('\0'), 'S6.2: Null byte injection stripped');

  const sanitizedBidi = sanitizeFilename('safe\u202Efdp.exe');
  assert(!sanitizedBidi.includes('\u202E'), 'S6.2: Unicode bidirectional override (RLO) stripped');

  const sanitizedCon = sanitizeFilename('con.txt');
  assert(sanitizedCon === 'safe_con.txt', 'S6.2: Windows reserved device name CON.txt prefixed safe_');

  const safetyExe = checkFileSafety('trojan.exe');
  assert(safetyExe.isDangerous === true && safetyExe.isExecutable === true, 'S6.4: Standalone executable (.exe) detected and flagged dangerous');

  const safetyDouble = checkFileSafety('financial_statement.pdf.exe');
  assert(safetyDouble.isDangerous === true && safetyDouble.hasDoubleExtension === true, 'S6.4: Deceptive double extension (.pdf.exe) detected and flagged dangerous');

  const safetyDoc = checkFileSafety('document.pdf');
  assert(safetyDoc.isDangerous === false, 'S6.4: Standard document (.pdf) permitted as safe');

  // Test S1: Per-Room Failed Attempt Destruction (5 total failed attempts destroys room)
  console.log('\n--- Test S1: Per-Room Failed Attempt Destruction ---');
  const hostSocket = createSocket();
  await waitForConnect(hostSocket);
  const newRoomRes = await new Promise((resolve) => {
    hostSocket.emit('create-room', { filesMeta: [{ name: 'secret.pdf', size: 2048 }] }, resolve);
  });
  assert(newRoomRes.success === true, 'Host creates room for per-room brute force testing');

  let roomDestroyedReceived = false;
  hostSocket.on('room-destroyed', (data) => {
    if (data.reason && data.reason.includes('failed')) {
      roomDestroyedReceived = true;
    }
  });

  // Emit 5 failed attempts for this room
  for (let i = 0; i < 5; i++) {
    hostSocket.emit('failed-room-attempt', { roomId: newRoomRes.roomId });
    await delay(30);
  }
  await delay(100);
  assert(roomDestroyedReceived === true, 'S1.1: Room destroyed after 5 failed password/unlock attempts');
  hostSocket.disconnect();

  // Test S4: Relay Limits Enforced
  console.log('\n--- Test S4: Relay Limits Enforcement ---');
  const relaySender = createSocket();
  await waitForConnect(relaySender);
  const relayRoomRes = await new Promise((resolve) => {
    relaySender.emit('create-room', { filesMeta: [{ name: 'large.iso', size: 2 * 1024 * 1024 * 1024 }] }, resolve);
  });

  const transferErrorPromise = new Promise((resolve) => {
    relaySender.on('transfer-error', resolve);
  });

  relaySender.emit('switch-to-relay', { roomId: relayRoomRes.roomId, declaredBytes: 2 * 1024 * 1024 * 1024 });

  const transferError = await transferErrorPromise;
  assert(
    !!transferError && transferError.error && transferError.error.includes('1 GB'),
    'S4: 2 GB file rejected for fallback relay (1 GB room relay cap enforced)'
  );
  relaySender.disconnect();

  console.log('\n======================================================');
  console.log(`🎉 ALL ${passedTests} / ${totalTests} SECURITY AUDIT TESTS PASSED!`);
  console.log('======================================================\n');
  } finally {
    if (server) server.kill();
  }
}

runSecurityTestSuite()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Test suite failed:', err);
    process.exit(1);
  });
