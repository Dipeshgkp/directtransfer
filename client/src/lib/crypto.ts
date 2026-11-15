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
