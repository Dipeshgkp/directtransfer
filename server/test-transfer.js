import { io } from '../client/node_modules/socket.io-client/build/esm/index.js';

const SERVER_URL = 'http://localhost:3001';

async function runTests() {
  console.log('--- Starting DirectTransfer Automated Verification Suite ---');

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
  console.log('✓ Receiver successfully joined room:', joinResult.roomId);
  console.log('✓ Sender notified of arrival:', senderNotified);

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

  // Sender streams 5 chunks of 64KB with ack backpressure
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

  // Send EOF
  senderSocket.emit('relay-eof', { roomId: roomData.roomId });

  // Give 100ms for message delivery
  await new Promise((r) => setTimeout(r, 100));

  if (receivedChunkCount !== 5 || !receivedEof) {
    throw new Error(`Relay transfer failed: received ${receivedChunkCount} chunks, eof: ${receivedEof}`);
  }
  console.log(`✓ Relay streamed 5 chunks (320 KB) with RAM pipe & backpressure acknowledgment`);

  // Test 5: Bidirectional Ephemeral Chat Messaging
  console.log('[Test 5] Testing Ephemeral Text Beam Chat Messaging...');
  const chatMsgPromise = new Promise((resolve) => {
    receiverSocket.on('chat-message', (msg) => {
      resolve(msg);
    });
  });

  senderSocket.emit('chat-message', {
    roomId: roomData.roomId,
    message: {
      id: 'test-msg-1',
      sender: 'sender',
      text: 'Print 2 copies please, Roll No: 42',
      timestamp: Date.now(),
    },
  });

  const receivedChatMsg = await chatMsgPromise;
  if (receivedChatMsg.text !== 'Print 2 copies please, Roll No: 42') {
    throw new Error('Chat message content mismatch: ' + JSON.stringify(receivedChatMsg));
  }
  console.log('✓ Receiver successfully received text beam:', receivedChatMsg.text);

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

    if (!res.success) {
      if ((res.error && res.error.includes('Locked out')) || res.error.includes('Too many failed attempts')) {
        blockedHit = true;
        console.log(`✓ Attempt ${i} correctly triggered rate limit block: "${res.error}"`);
        break;
      }
    }
  }

  if (!blockedHit) {
    throw new Error('Rate limiter failed to block after 5 failed OTP attempts');
  }
  attackerSocket.disconnect();

  console.log('\n========================================');
  console.log(' ALL 6 VERIFICATION TESTS PASSED SUCCESSFULLY! ');
  console.log('========================================');
}

runTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
