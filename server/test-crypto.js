import { webcrypto } from 'node:crypto';
const crypto = webcrypto;

// Test ECDH key derivation and AES-GCM encryption/decryption
async function testCrypto() {
  console.log('Testing ECDH Key Derivation...');

  // 1. Sender generates ECDH
  const senderKeys = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits']
  );
  const senderPubRaw = await crypto.subtle.exportKey('spki', senderKeys.publicKey);

  // 2. Receiver generates ECDH
  const receiverKeys = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits']
  );
  const receiverPubRaw = await crypto.subtle.exportKey('spki', receiverKeys.publicKey);

  // 3. Sender imports receiver public key and derives shared key
  const importedReceiverPub = await crypto.subtle.importKey(
    'spki',
    receiverPubRaw,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );
  const senderDerivedKey = await crypto.subtle.deriveKey(
    { name: 'ECDH', public: importedReceiverPub },
    senderKeys.privateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  // 4. Receiver imports sender public key and derives shared key
  const importedSenderPub = await crypto.subtle.importKey(
    'spki',
    senderPubRaw,
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );
  const receiverDerivedKey = await crypto.subtle.deriveKey(
    { name: 'ECDH', public: importedSenderPub },
    receiverKeys.privateKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  // 5. Test Encrypt with senderDerivedKey and Decrypt with receiverDerivedKey
  const originalData = Buffer.from('Hello DirectTransfer World! This is a test file contents.');
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    senderDerivedKey,
    originalData
  );

  // Combine IV + ciphertext
  const packet = new Uint8Array(iv.byteLength + ciphertext.byteLength);
  packet.set(iv, 0);
  packet.set(new Uint8Array(ciphertext), iv.byteLength);

  // Receiver decrypts
  const rxIv = packet.slice(0, 12);
  const rxCiphertext = packet.slice(12);

  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: rxIv },
    receiverDerivedKey,
    rxCiphertext
  );

  const decryptedText = Buffer.from(decrypted).toString();
  console.log('Decrypted text matches:', decryptedText === originalData.toString());

  // NOW TEST WHAT HAPPENED IN THE BUG:
  // If Sender used an independent AES key:
  const independentAesKey = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
  const badCiphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    independentAesKey,
    originalData
  );
  try {
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      receiverDerivedKey,
      badCiphertext
    );
    console.log('FAIL: should have thrown');
  } catch (err) {
    console.log('CONFIRMED BUG: Decrypting with wrong key throws:', err.message);
  }
}

testCrypto().catch(console.error);
