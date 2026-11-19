/**
 * End-to-End Encryption (E2EE) utilities using Web Crypto API.
 * Supports AES-GCM 256-bit symmetric encryption and ECDH (P-256) key agreement.
 */

// Convert ArrayBuffer to URL-safe Base64
export function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

// Convert URL-safe Base64 to ArrayBuffer
export function base64UrlToBuffer(base64url: string): ArrayBuffer {
  let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Generates an AES-256-GCM symmetric key
 */
export async function generateAesKey(): Promise<CryptoKey> {
  return window.crypto.subtle.generateKey(
    {
      name: 'AES-GCM',
      length: 256,
    },
    true,
    ['encrypt', 'decrypt']
  );
}

/**
 * Exports AES key to URL-safe base64 string
 */
export async function exportAesKey(key: CryptoKey): Promise<string> {
  const raw = await window.crypto.subtle.exportKey('raw', key);
  return bufferToBase64Url(raw);
}

/**
 * Imports AES key from URL-safe base64 string
 */
export async function importAesKey(base64url: string): Promise<CryptoKey> {
  const buffer = base64UrlToBuffer(base64url);
  return window.crypto.subtle.importKey(
    'raw',
    buffer,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

/**
 * Generates an ECDH key pair on the P-256 curve
 */
export async function generateEcdhKeyPair(): Promise<CryptoKeyPair> {
  return window.crypto.subtle.generateKey(
    {
      name: 'ECDH',
      namedCurve: 'P-256',
    },
    true,
    ['deriveKey', 'deriveBits']
  );
}

/**
 * Exports ECDH public key to base64url string
 */
export async function exportPublicKey(key: CryptoKey): Promise<string> {
  const spki = await window.crypto.subtle.exportKey('spki', key);
  return bufferToBase64Url(spki);
}

/**
 * Imports peer's ECDH public key from base64url string
 */
export async function importPublicKey(base64url: string): Promise<CryptoKey> {
  const buffer = base64UrlToBuffer(base64url);
  return window.crypto.subtle.importKey(
    'spki',
    buffer,
    {
      name: 'ECDH',
      namedCurve: 'P-256',
    },
    true,
    []
  );
}

/**
 * Derives shared AES-256-GCM symmetric key from own ECDH private key and peer's ECDH public key
 */
export async function deriveSharedAesKey(
  ownPrivateKey: CryptoKey,
  peerPublicKey: CryptoKey
): Promise<CryptoKey> {
  return window.crypto.subtle.deriveKey(
    {
      name: 'ECDH',
      public: peerPublicKey,
    },
    ownPrivateKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts an ArrayBuffer chunk with AES-GCM.
 * Prepends the 12-byte initialization vector (IV) to the output buffer:
 * Output = [12-byte IV][Ciphertext + 16-byte Auth Tag]
 */
export async function encryptChunk(
  key: CryptoKey,
  plaintextBuffer: ArrayBuffer
): Promise<ArrayBuffer> {
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
    },
    key,
    plaintextBuffer
  );

  const result = new Uint8Array(iv.byteLength + ciphertext.byteLength);
  result.set(iv, 0);
  result.set(new Uint8Array(ciphertext), iv.byteLength);

  return result.buffer;
}

/**
 * Decrypts an encrypted chunk [12-byte IV][Ciphertext + Auth Tag] using AES-GCM
 */
export async function decryptChunk(
  key: CryptoKey,
  encryptedBuffer: ArrayBuffer
): Promise<ArrayBuffer> {
  const bytes = new Uint8Array(encryptedBuffer);
  if (bytes.byteLength < 12 + 16) {
    throw new Error('Encrypted chunk is too small to contain IV and auth tag');
  }

  const iv = bytes.slice(0, 12);
  const ciphertext = bytes.slice(12);

  return window.crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv,
    },
    key,
    ciphertext
  );
}

/**
 * Derives an AES-256-GCM CryptoKey from a user-supplied password using PBKDF2 (100,000 iterations).
 */
export async function deriveKeyFromPassword(
  password: string,
  salt: Uint8Array
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const passwordKey = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 100000,
      hash: 'SHA-256',
    },
    passwordKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts arbitrary text (like the room AES key) using a user password.
 * Returns salt, IV, and ciphertext in URL-safe Base64.
 */
export async function encryptTextWithPassword(
  password: string,
  plaintext: string
): Promise<{ salt: string; iv: string; ciphertext: string }> {
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKeyFromPassword(password, salt);

  const enc = new TextEncoder();
  const encryptedBuf = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    enc.encode(plaintext)
  );

  return {
    salt: bufferToBase64Url(salt.buffer),
    iv: bufferToBase64Url(iv.buffer),
    ciphertext: bufferToBase64Url(encryptedBuf),
  };
}

/**
 * Decrypts text encrypted with encryptTextWithPassword.
 */
export async function decryptTextWithPassword(
  password: string,
  ciphertextBase64: string,
  saltBase64: string,
  ivBase64: string
): Promise<string> {
  const salt = new Uint8Array(base64UrlToBuffer(saltBase64));
  const iv = new Uint8Array(base64UrlToBuffer(ivBase64));
  const ciphertext = base64UrlToBuffer(ciphertextBase64);

  const key = await deriveKeyFromPassword(password, salt);
  const decryptedBuf = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ciphertext
  );

  const dec = new TextDecoder();
  return dec.decode(decryptedBuf);
}

/**
 * Computes a SHA-256 hex digest of an ArrayBuffer (for file integrity verification)
 */
export async function computeSha256(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Generates a Short Authentication String (SAS) / fingerprint from a key or session identifier
 * Allows sender & receiver to verify session integrity out-of-band to prevent MITM attacks.
 */
export async function generateVerificationSas(identifier: string): Promise<string> {
  const enc = new TextEncoder();
  const hashBuf = await window.crypto.subtle.digest('SHA-256', enc.encode(identifier));
  const bytes = new Uint8Array(hashBuf);
  // Generate 6-digit numeric SAS + 3-word mnemonic
  const num = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  const sasCode = (num % 1000000).toString().padStart(6, '0');
  return `${sasCode.slice(0, 3)} - ${sasCode.slice(3)}`;
}
