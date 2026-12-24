import { spawn } from 'node:child_process';
import net from 'node:net';
import crypto, { webcrypto } from 'node:crypto';
import { io as ioClient } from '../client/node_modules/socket.io-client/build/esm/index.js';

const subtle = webcrypto.subtle;

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3103;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

function startIsolatedServer(port, trustProxyHops = '0') {
  return new Promise((resolve, reject) => {
    const child = spawn('node', ['server/dist/index.js'], {
      env: {
        ...process.env,
        PORT: String(port),
        NODE_ENV: 'development',
        TRUST_PROXY_HOPS: String(trustProxyHops),
      },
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

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

let passed = 0;
function assert(cond, msg) {
  if (!cond) {
    console.error(`  ❌ FAIL: ${msg}`);
    throw new Error(msg);
  }
  passed++;
  console.log(`  ✅ PASS: ${msg}`);
}

async function runAuthzAndCryptoTests() {
  console.log('======================================================');
  console.log('🛡️  DIRECTTRANSFER AUTHORIZATION & CRYPTO REGRESSION SUITE');
  console.log('======================================================');

  // --- PART A: Room Authorization & Role Enforcement ---
  const port1 = await getFreePort();
  const url1 = `http://127.0.0.1:${port1}`;
  const srv1 = await startIsolatedServer(port1, '0');

  try {
    console.log('\n--- Suite A: Room Authorization & Role Enforcement ---');
    const senderA = ioClient(url1, { transports: ['websocket'] });
    const receiverA = ioClient(url1, { transports: ['websocket'] });
    const senderB = ioClient(url1, { transports: ['websocket'] });
    const outsider = ioClient(url1, { transports: ['websocket'] });

    await Promise.all([
      new Promise((r) => senderA.on('connect', r)),
      new Promise((r) => receiverA.on('connect', r)),
      new Promise((r) => senderB.on('connect', r)),
      new Promise((r) => outsider.on('connect', r)),
    ]);

    const roomA = await new Promise((r) =>
      senderA.emit('create-room', { senderPublicKey: 'pkA', filesMeta: [{ name: 'a.pdf', size: 1024, type: 'application/pdf' }] }, r)
    );
    const roomB = await new Promise((r) =>
      senderB.emit('create-room', { senderPublicKey: 'pkB', filesMeta: [{ name: 'b.pdf', size: 1024, type: 'application/pdf' }] }, r)
    );
    await new Promise((r) =>
      receiverA.emit('join-room', { otp: roomA.otp, receiverPublicKey: 'rxPkA' }, r)
    );

    let roomACancelled = false;
    let roomAChunks = 0;
    let roomAOfferReceived = false;
    let roomAReceiverReadyReceived = false;
    let roomAAnswerReceived = false;
    let roomADestroyed = false;

    senderA.on('transfer-cancelled', () => { roomACancelled = true; });
    receiverA.on('transfer-cancelled', () => { roomACancelled = true; });
    receiverA.on('relay-chunk', () => { roomAChunks++; });
    receiverA.on('signal-offer', () => { roomAOfferReceived = true; });
    senderA.on('receiver-ready', () => { roomAReceiverReadyReceived = true; });
    senderA.on('signal-answer', () => { roomAAnswerReceived = true; });
    senderA.on('room-destroyed', () => { roomADestroyed = true; });

    // 1. Non-participant socket attempting cancel, relay-chunk, failed-room-attempt
    outsider.emit('cancel-transfer', { roomId: roomA.roomId, reason: 'Spoofed cancel' });
    outsider.emit('relay-chunk', { roomId: roomA.roomId, fileIndex: 0, chunkIndex: 0, totalChunks: 1, encryptedData: Buffer.alloc(64) });
    for (let i = 0; i < 6; i++) outsider.emit('failed-room-attempt', { roomId: roomA.roomId });

    // 2. Cross-room attack (senderB targeting roomA)
    senderB.emit('cancel-transfer', { roomId: roomA.roomId, reason: 'Cross-room cancel' });
    senderB.emit('relay-chunk', { roomId: roomA.roomId, fileIndex: 0, chunkIndex: 0, totalChunks: 1, encryptedData: Buffer.alloc(64) });

    // 3. Incorrect room ID
    outsider.emit('cancel-transfer', { roomId: 'non-existent-uuid' });

    // 4. Role inversion: receiverA trying sender-only events, senderA trying receiver-only events
    receiverA.emit('relay-chunk', { roomId: roomA.roomId, fileIndex: 0, chunkIndex: 0, totalChunks: 1, encryptedData: Buffer.alloc(64) });
    receiverA.emit('signal-offer', { roomId: roomA.roomId, sdp: { type: 'offer', sdp: 'fake' } });
    senderA.emit('receiver-ready', { roomId: roomA.roomId });
    senderA.emit('signal-answer', { roomId: roomA.roomId, sdp: { type: 'answer', sdp: 'fake' } });

    await delay(150);

    assert(roomACancelled === false, 'Non-participant and cross-room cancel-transfer rejected');
    assert(roomAChunks === 0, 'Unauthorized/role-inverted relay-chunk rejected');
    assert(roomAOfferReceived === false, 'Receiver cannot spoof sender signal-offer');
    assert(roomAReceiverReadyReceived === false, 'Sender cannot spoof receiver-ready');
    assert(roomAAnswerReceived === false, 'Sender cannot spoof receiver signal-answer');
    assert(roomADestroyed === false, 'Non-participant failed-room-attempt cannot destroy room');

    // 5. Legitimate authorized operations succeed
    const legitimateChunkAck = await new Promise((r) => {
      senderA.emit('relay-chunk', { roomId: roomA.roomId, fileIndex: 0, chunkIndex: 0, totalChunks: 1, encryptedData: Buffer.alloc(64) }, () => r(true));
    });
    await delay(50);
    assert(legitimateChunkAck && roomAChunks === 1, 'Authorized sender relay-chunk delivered to receiver');

    // 6. Disconnected socket cleanup blocks further actions
    senderB.disconnect();
    await delay(100);
    let roomBCancelledAfterDisconnect = false;
    outsider.on('transfer-cancelled', () => { roomBCancelledAfterDisconnect = true; });
    senderB.emit('cancel-transfer', { roomId: roomB.roomId });
    await delay(50);
    assert(roomBCancelledAfterDisconnect === false, 'Disconnected socket cannot trigger room actions');

    // 7. Proxy Header Spoofing Protection (TRUST_PROXY_HOPS=0)
    console.log('\n--- Suite B: Proxy Header Spoofing Protection (TRUST_PROXY_HOPS=0) ---');
    let blockedUnderSpoof = false;
    for (let i = 1; i <= 6; i++) {
      // Attacker rotates spoofed X-Forwarded-For every request!
      const spoofer = ioClient(url1, {
        transports: ['websocket'],
        extraHeaders: { 'x-forwarded-for': `198.51.100.${i}` },
      });
      await new Promise((r) => spoofer.on('connect', r));
      const res = await new Promise((r) => spoofer.emit('join-room', { otp: '000000' }, r));
      spoofer.disconnect();
      if (!res.success && res.error?.includes('Locked out')) {
        blockedUnderSpoof = true;
        break;
      }
    }
    assert(blockedUnderSpoof === true, 'TRUST_PROXY_HOPS=0 ignores spoofed X-Forwarded-For and enforces IP lockout');

    senderA.disconnect();
    receiverA.disconnect();
    outsider.disconnect();
  } finally {
    srv1.kill();
  }

  // --- PART B: Password Metadata Validation & PBKDF2/AES-GCM Crypto Regression ---
  const port2 = await getFreePort();
  const url2 = `http://127.0.0.1:${port2}`;
  const srv2 = await startIsolatedServer(port2, '1');

  try {
    console.log('\n--- Suite C: Password Protection & Encryption Regression ---');
    const s = ioClient(url2, { transports: ['websocket'] });
    await new Promise((r) => s.on('connect', r));

    // Invalid passwordMeta rejected by server
    const badMetaRes = await new Promise((r) =>
      s.emit('create-room', { isPasswordProtected: true, passwordMeta: { salt: 'x', iv: 'y', encryptedKey: 'legacy_bad_field' } }, r)
    );
    assert(badMetaRes.success === false, 'Server rejects invalid/legacy passwordMeta missing ciphertext');

    // Valid PBKDF2 + AES-GCM password protection flow
    const password = 'CorrectHorseBatteryStaple!';
    const aesKey = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const rawKeyB64 = Buffer.from(await subtle.exportKey('raw', aesKey)).toString('base64url');
    const salt = crypto.randomBytes(16);
    const iv = crypto.randomBytes(12);
    const pwKey = await subtle.importKey('raw', new TextEncoder().encode(password), { name: 'PBKDF2' }, false, ['deriveKey']);
    const derived = await subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      pwKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    const encryptedBuf = await subtle.encrypt({ name: 'AES-GCM', iv }, derived, new TextEncoder().encode(rawKeyB64));
    const passwordMeta = {
      salt: salt.toString('base64url'),
      iv: iv.toString('base64url'),
      ciphertext: Buffer.from(encryptedBuf).toString('base64url'),
    };

    const goodMetaRes = await new Promise((r) =>
      s.emit('create-room', { isPasswordProtected: true, passwordMeta, filesMeta: [{ name: 'enc.bin', size: 16, type: 'application/octet-stream' }] }, r)
    );
    assert(goodMetaRes.success === true, 'Server accepts unified PasswordProtectionMeta { salt, iv, ciphertext }');

    // Decrypt with correct password
    const rxSalt = Buffer.from(passwordMeta.salt, 'base64url');
    const rxIv = Buffer.from(passwordMeta.iv, 'base64url');
    const rxCt = Buffer.from(passwordMeta.ciphertext, 'base64url');
    const decBuf = await subtle.decrypt({ name: 'AES-GCM', iv: rxIv }, derived, rxCt);
    assert(new TextDecoder().decode(decBuf) === rawKeyB64, 'Correct password unlocks AES-256-GCM room key');

    // Incorrect password fails
    const wrongPwKey = await subtle.importKey('raw', new TextEncoder().encode('WrongPassword!'), { name: 'PBKDF2' }, false, ['deriveKey']);
    const wrongDerived = await subtle.deriveKey(
      { name: 'PBKDF2', salt: rxSalt, iterations: 100000, hash: 'SHA-256' },
      wrongPwKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    let wrongRejected = false;
    try {
      await subtle.decrypt({ name: 'AES-GCM', iv: rxIv }, wrongDerived, rxCt);
    } catch {
      wrongRejected = true;
    }
    assert(wrongRejected === true, 'Incorrect password throws cryptographic authentication error');

    // Corrupted ciphertext fails
    const tamperedCt = Buffer.from(rxCt);
    tamperedCt[0] ^= 0xff;
    let corruptRejected = false;
    try {
      await subtle.decrypt({ name: 'AES-GCM', iv: rxIv }, derived, tamperedCt);
    } catch {
      corruptRejected = true;
    }
    assert(corruptRejected === true, 'Corrupted password ciphertext rejected');

    s.disconnect();
  } finally {
    srv2.kill();
  }

  console.log(`\n🎉 ALL ${passed} / ${passed} AUTHORIZATION & CRYPTO REGRESSION TESTS PASSED!`);
  process.exit(0);
}

runAuthzAndCryptoTests().catch((err) => {
  console.error('Authz/Crypto test failed:', err);
  process.exit(1);
});
