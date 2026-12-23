/**
 * Privacy PIN hashing (Web Crypto PBKDF2-SHA256, per-user random salt).
 * Stored format: pbkdf2_sha256$<iterations>$<salt_base64>$<hash_base64>
 * Never log or return PINs or hashes.
 */
import { toEnglishDigits } from '../shared/persian';

export const PIN_PBKDF2_ITERATIONS = 100_000;
export const PIN_SALT_BYTES = 16;
export const PIN_KEY_BITS = 256;

const HASH_PREFIX = 'pbkdf2_sha256';
const PIN_PATTERN = /^\d{4,8}$/;

/** Normalizes Persian/Arabic digits to ASCII and validates 4–8 digits. Returns null when invalid. */
export function normalizePin(input: unknown): string | null {
  if (typeof input !== 'string' && typeof input !== 'number') return null;
  const normalized = toEnglishDigits(String(input)).trim();
  return PIN_PATTERN.test(normalized) ? normalized : null;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function derivePinBits(pin: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const saltBuffer = salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer;
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBuffer, iterations },
    keyMaterial,
    PIN_KEY_BITS
  );
  return new Uint8Array(bits);
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/** Hashes a validated PIN with a fresh random salt. */
export async function hashPin(pin: string): Promise<string> {
  const normalized = normalizePin(pin);
  if (!normalized) {
    throw new Error('Invalid PIN format');
  }
  const salt = new Uint8Array(PIN_SALT_BYTES);
  crypto.getRandomValues(salt);
  const derived = await derivePinBits(normalized, salt, PIN_PBKDF2_ITERATIONS);
  return `${HASH_PREFIX}$${PIN_PBKDF2_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(derived)}`;
}

/** Verifies a PIN against a stored hash string. Returns false for malformed input or stored values. */
export async function verifyPin(pin: unknown, stored: string | null | undefined): Promise<boolean> {
  const normalized = normalizePin(pin);
  if (!normalized || !stored) return false;
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== HASH_PREFIX) return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1_000 || iterations > 2_000_000) return false;
  const salt = base64ToBytes(parts[2]);
  const expected = base64ToBytes(parts[3]);
  if (!salt || !expected || salt.length < 8 || expected.length !== PIN_KEY_BITS / 8) return false;
  try {
    const actual = await derivePinBits(normalized, salt, iterations);
    return constantTimeEqual(actual, expected);
  } catch {
    return false;
  }
}
