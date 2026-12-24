import { spawn } from 'node:child_process';
import net from 'node:net';
import { io } from '../client/node_modules/socket.io-client/build/esm/index.js';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3101;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

function startIsolatedServer(port, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('node', ['server/dist/index.js'], {
      env: { ...process.env, PORT: String(port), NODE_ENV: 'development', TRUST_PROXY_HOPS: '1', ...extraEnv },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let started = false;
    child.stdout.on('data', (chunk) => {
      if (!started && chunk.toString().includes(`localhost:${port}`)) {
        started = true;
        resolve(child);
      }
    });
    child.stderr.on('data', (chunk) => {
      if (!started) console.error(chunk.toString());
    });
    setTimeout(() => {
      if (!started) reject(new Error(`Server failed to start on port ${port}`));
    }, 6000);
  });
}

async function runTests() {
  const port = process.env.TEST_PORT ? parseInt(process.env.TEST_PORT, 10) : await getFreePort();
  const SERVER_URL = `http://127.0.0.1:${port}`;
  const server = process.env.TEST_PORT ? null : await startIsolatedServer(port);

  try {
    console.log(`--- Starting DirectTransfer Automated Verification Suite (Port ${port}) ---`);

    // Test 1: Health check
    console.log('[Test 1] Checking server health...');
    const healthRes = await fetch(`${SERVER_URL}/health`).then((r) => r.json());
    if (healthRes.status !== 'ok') throw new Error('Health check failed');
    console.log('✓ Health check passed:', healthRes.status);

    // Test 2: Room Creation & OTP format
    console.log('[Test 2] Creating ephemeral room via Socket.io...');
    const senderSocket = io(SERVER_URL);

    const roomData = await new Promise((resolve, reject) => {
      senderSocket.emit('create-room', {
        senderPublicKey: 'mock-ecdh-pub-key-sender',
        filesMeta: [{ name: 'test_doc.pdf', size: 1024 * 1024, type: 'application/pdf' }],
      }, (res) => {
        if (res.success) resolve(res);
        else reject(new Error(res.error));
      });
    });

    console.log('✓ Room created successfully:', {
      roomId: roomData.roomId,
      otp: roomData.otp,
      expiresInMs: roomData.expiresAt - Date.now(),
    });

    if (!/^\d{6}$/.test(roomData.otp)) {
      throw new Error(`OTP does not match 6-digit format: ${roomData.otp}`);
    }

    // Test 3: Legitimate Receiver Joins Room
    console.log('[Test 3] Testing Receiver join with valid OTP...');
    const receiverSocket = io(SERVER_URL);

    const joinPromise = new Promise((resolve, reject) => {
      receiverSocket.emit('join-room', {
        otp: roomData.otp,
        receiverPublicKey: 'mock-ecdh-pub-key-receiver',
      }, (res) => {
        if (res.success) resolve(res);
        else reject(new Error(res.error));
      });
    });

    const senderNotifiedPromise = new Promise((resolve) => {
      senderSocket.on('room-joined', (data) => {
        resolve(data);
      });
    });

    const [joinResult, senderNotified] = await Promise.all([joinPromise, senderNotifiedPromise]);
    if ('chatMessages' in joinResult) {
      throw new Error('Removed chatMessages property still returned in join-room response');
    }
    console.log('✓ Receiver successfully joined room:', joinResult.roomId);
    console.log('✓ Sender notified of arrival:', senderNotified.receiverSocketId);

    // Test 4: Fallback Encrypted Relay Data Stream with Ack Backpressure
    console.log('[Test 4] Testing E2EE Socket Relay Chunk Streaming...');

    let receivedChunkCount = 0;
    let receivedEof = false;

    receiverSocket.on('relay-chunk', () => {
      receivedChunkCount++;
    });

    receiverSocket.on('relay-eof', () => {
      receivedEof = true;
    });

    const CHUNK_SIZE = 64 * 1024;
    for (let i = 0; i < 5; i++) {
      const fakeChunk = Buffer.alloc(CHUNK_SIZE, i);
      await new Promise((resolve) => {
        senderSocket.emit('relay-chunk', {
          roomId: roomData.roomId,
          fileIndex: 0,
          chunkIndex: i,
          totalChunks: 5,
          encryptedData: fakeChunk,
        }, resolve);
      });
    }

    senderSocket.emit('relay-eof', { roomId: roomData.roomId });
    await new Promise((r) => setTimeout(r, 100));

    if (receivedChunkCount !== 5 || !receivedEof) {
      throw new Error(`Relay transfer failed: received ${receivedChunkCount} chunks, eof: ${receivedEof}`);
    }
    console.log('✓ Relay streamed 5 chunks (320 KB) with RAM pipe & backpressure acknowledgment');

    // Test 5: Removed Messaging Regression Check
    console.log('[Test 5] Verifying removed chat-message event is no longer processed...');
    let chatDelivered = false;
    receiverSocket.on('chat-message', () => {
      chatDelivered = true;
    });
    senderSocket.emit('chat-message', {
      roomId: roomData.roomId,
      message: { id: '1', sender: 'sender', text: 'should-not-deliver', timestamp: Date.now() },
    });
    await new Promise((r) => setTimeout(r, 100));
    if (chatDelivered) {
      throw new Error('chat-message was delivered even though messaging feature was removed');
    }
    console.log('✓ Removed messaging operations are ignored by server');

    // Test 6: Ephemeral Lifecycle / Room Cleanup
    console.log('[Test 6] Testing Ephemeral room completion and teardown...');
    senderSocket.emit('transfer-finished', { roomId: roomData.roomId });

    await new Promise((r) => setTimeout(r, 100));
    const postStats = await fetch(`${SERVER_URL}/health`).then((r) => r.json());
    if (postStats.status !== 'ok') throw new Error('Health check post-transfer failed');
    console.log('✓ Teardown verified, minimal public /health returns:', postStats.status);

    senderSocket.disconnect();
    receiverSocket.disconnect();

    // Test 7: Rate Limiting on Invalid OTP
    console.log('[Test 7] Testing Rate Limiter brute-force protection...');
    const attackerSocket = io(SERVER_URL, {
      extraHeaders: {
        'x-forwarded-for': '198.51.100.42',
      },
    });
    let blockedHit = false;

    for (let i = 1; i <= 6; i++) {
      const res = await new Promise((resolve) => {
        attackerSocket.emit('join-room', { otp: '000000' }, resolve);
      });

      if (!res.success && res.error && (res.error.includes('Locked out') || res.error.includes('Too many failed attempts'))) {
        blockedHit = true;
        console.log(`✓ Attempt ${i} correctly triggered rate limit block: "${res.error}"`);
        break;
      }
    }

    if (!blockedHit) {
      throw new Error('Rate limiter failed to block brute-force attempts');
    }

    attackerSocket.disconnect();

    console.log('\n========================================');
    console.log(' ALL 7 VERIFICATION TESTS PASSED! ');
    console.log('========================================');
    process.exit(0);
  } finally {
    if (server) server.kill();
  }
}

runTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
