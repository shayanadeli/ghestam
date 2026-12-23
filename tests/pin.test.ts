import { describe, expect, it } from 'vitest';
import {
  hashPin,
  normalizePin,
  PIN_KEY_BITS,
  PIN_PBKDF2_ITERATIONS,
  PIN_SALT_BYTES,
  verifyPin,
} from '../src/worker/pin';

function decodeB64(b64: string): Uint8Array {
  const bin = atob(b64);
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

describe('normalizePin', () => {
  it('accepts 4–8 ASCII digits, trimming surrounding whitespace', () => {
    expect(normalizePin('4821')).toBe('4821');
    expect(normalizePin(' 12345678 ')).toBe('12345678');
    expect(normalizePin('0000')).toBe('0000');
  });

  it('normalizes Persian and Arabic-Indic digits', () => {
    expect(normalizePin('۴۸۲۱')).toBe('4821');
    expect(normalizePin('٠١٢٣٤٥٦٧')).toBe('01234567');
    expect(normalizePin('۱۲ab')).toBeNull();
  });

  it('rejects invalid lengths, characters and non-string/number inputs', () => {
    expect(normalizePin('123')).toBeNull();
    expect(normalizePin('123456789')).toBeNull();
    expect(normalizePin('12a4')).toBeNull();
    expect(normalizePin('12 34')).toBeNull();
    expect(normalizePin('')).toBeNull();
    expect(normalizePin('   ')).toBeNull();
    expect(normalizePin(null)).toBeNull();
    expect(normalizePin(undefined)).toBeNull();
    expect(normalizePin({})).toBeNull();
    expect(normalizePin([])).toBeNull();
    expect(normalizePin(1234)).toBe('1234');
    expect(normalizePin(123)).toBeNull();
    expect(normalizePin(true)).toBeNull();
  });
});

describe('PBKDF2 PIN hashing', () => {
  it('produces the documented hash format with 100k iterations, 16-byte salt and 32-byte key', async () => {
    const stored = await hashPin('4821');
    const parts = stored.split('$');
    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe('pbkdf2_sha256');
    expect(parts[1]).toBe(String(PIN_PBKDF2_ITERATIONS));
    expect(PIN_PBKDF2_ITERATIONS).toBe(100_000);
    expect(parts[1]).toBe('100000');
    expect(decodeB64(parts[2])).toHaveLength(PIN_SALT_BYTES);
    expect(PIN_SALT_BYTES).toBe(16);
    expect(decodeB64(parts[3])).toHaveLength(PIN_KEY_BITS / 8);
    expect(decodeB64(parts[3])).toHaveLength(32);
  });

  it('uses a fresh random salt on every hash', async () => {
    const a = await hashPin('4821');
    const b = await hashPin('4821');
    const [ap, bp] = [a.split('$'), b.split('$')];
    expect(ap[2]).not.toBe(bp[2]);
    expect(ap[3]).not.toBe(bp[3]);
    expect(a).not.toBe(b);
  });

  it('verifies correct PIN (ASCII and Persian digits) and rejects wrong PIN', async () => {
    const stored = await hashPin('4821');
    expect(await verifyPin('4821', stored)).toBe(true);
    expect(await verifyPin(' 4821 ', stored)).toBe(true);
    expect(await verifyPin('۴۸۲۱', stored)).toBe(true);
    expect(await verifyPin(4821, stored)).toBe(true);
    expect(await verifyPin('4822', stored)).toBe(false);
    expect(await verifyPin('48210', stored)).toBe(false);
    expect(await verifyPin('', stored)).toBe(false);
    expect(await verifyPin('abcd', stored)).toBe(false);
    expect(await verifyPin(null, stored)).toBe(false);
  });

  it('hashes Persian-digit PINs identically to their ASCII equivalent', async () => {
    const stored = await hashPin('۴۸۲۱');
    expect(await verifyPin('4821', stored)).toBe(true);
    expect(await verifyPin('۴۸۲۱', stored)).toBe(true);
  });

  it('rejects malformed stored hashes without throwing', async () => {
    const valid = await hashPin('4821');
    const [prefix, iter, salt, hash] = valid.split('$');
    const cases = [
      null,
      undefined,
      '',
      'plain-text-pin',
      valid.replace(prefix, 'pbkdf2_sha1'),
      [prefix, 'abc', salt, hash].join('$'),
      [prefix, '999', salt, hash].join('$'),
      [prefix, '5000000', salt, hash].join('$'),
      [prefix, iter, salt].join('$'),
      [prefix, iter, salt, hash, 'extra'].join('$'),
      [prefix, iter, '!!!!', hash].join('$'),
      [prefix, iter, btoa('short'), hash].join('$'),
      [prefix, iter, salt, btoa('short-key')].join('$'),
      [prefix, iter, '', ''].join('$'),
    ];
    for (const stored of cases) {
      expect(await verifyPin('4821', stored as string | null | undefined)).toBe(false);
    }
  });

  it('throws when hashing an invalid PIN', async () => {
    await expect(hashPin('123')).rejects.toThrow('Invalid PIN format');
    await expect(hashPin('12ab')).rejects.toThrow('Invalid PIN format');
  });
});
