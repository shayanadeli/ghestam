import { describe, expect, it } from 'vitest';
import {
  extractBearerToken,
  hmacSha256Raw,
  parseCookie,
  timingSafeEqualHex,
  toHex,
  verifyTelegramInitData,
} from '../src/worker/auth';

const BOT_TOKEN = 'qa-synthetic-bot-token';

async function signInitData(params: Record<string, string>, botToken = BOT_TOKEN): Promise<string> {
  const search = new URLSearchParams(params);
  const pairs: string[] = [];
  for (const [k, v] of search.entries()) {
    if (k === 'hash') continue;
    pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join('\n');
  const enc = new TextEncoder();
  const secretKey = await hmacSha256Raw(enc.encode('WebAppData'), botToken);
  const hash = toHex(await hmacSha256Raw(secretKey, dataCheckString));
  search.set('hash', hash);
  return search.toString();
}

function baseParams(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    query_id: 'AAHdF6IQAAAAAN0XohDhrOrc',
    user: JSON.stringify({ id: 123456789, first_name: 'علی', last_name: 'تست', username: 'ali_qa' }),
    auth_date: '1797000000',
    ...overrides,
  };
}

describe('extractBearerToken', () => {
  it('extracts tokens with case-insensitive Bearer scheme and trims whitespace', () => {
    expect(extractBearerToken('Bearer abc123')).toBe('abc123');
    expect(extractBearerToken('bearer abc123')).toBe('abc123');
    expect(extractBearerToken('BEARER   abc123  ')).toBe('abc123');
  });

  it('returns null for missing or malformed headers', () => {
    expect(extractBearerToken(undefined)).toBeNull();
    expect(extractBearerToken('')).toBeNull();
    expect(extractBearerToken('Basic abc123')).toBeNull();
    expect(extractBearerToken('Bearer')).toBeNull();
    expect(extractBearerToken('Bearer   ')).toBeNull();
    expect(extractBearerToken('Bearer a b')).toBeNull();
    expect(extractBearerToken('Token abc')).toBeNull();
  });
});

describe('parseCookie', () => {
  it('finds a named cookie, decodes URI components and trims values', () => {
    expect(parseCookie('ghestam_session=abc123', 'ghestam_session')).toBe('abc123');
    expect(parseCookie('a=1; ghestam_session=abc%2Fdef%3D; b=2', 'ghestam_session')).toBe('abc/def=');
    expect(parseCookie('foo=bar; ghestam_session=  spaced  ', 'ghestam_session')).toBe('spaced');
    expect(parseCookie('other=x', 'ghestam_session')).toBeNull();
    expect(parseCookie(undefined, 'ghestam_session')).toBeNull();
    expect(parseCookie('', 'ghestam_session')).toBeNull();
    expect(parseCookie('malformed; ghestam_session', 'ghestam_session')).toBeNull();
    expect(parseCookie('ghestam_session=%E0%A4%A', 'ghestam_session')).toBe('%E0%A4%A');
  });
});

describe('timingSafeEqualHex', () => {
  it('compares equal-length strings and rejects mismatches or length differences', () => {
    expect(timingSafeEqualHex('abcdef', 'abcdef')).toBe(true);
    expect(timingSafeEqualHex('', '')).toBe(true);
    expect(timingSafeEqualHex('abcdef', 'abcdeg')).toBe(false);
    expect(timingSafeEqualHex('abcdef', 'abcde')).toBe(false);
    expect(timingSafeEqualHex('ABCDEF', 'abcdef')).toBe(false);
  });
});

describe('verifyTelegramInitData', () => {
  it('accepts a correctly HMAC-signed initData payload', async () => {
    const initData = await signInitData(baseParams());
    const verified = await verifyTelegramInitData(initData, BOT_TOKEN, 1797000600);
    expect(verified).not.toBeNull();
    expect(verified?.authDate).toBe(1797000000);
    expect(verified?.user.id).toBe(123456789);
    expect(verified?.user.username).toBe('ali_qa');
    expect(verified?.displayName).toBe('علی تست');
  });

  it('falls back to username then default display name', async () => {
    const withUsername = await signInitData(
      baseParams({ user: JSON.stringify({ id: 42, username: 'only_user' }) })
    );
    expect((await verifyTelegramInitData(withUsername, BOT_TOKEN, 1797000600))?.displayName).toBe('only_user');

    const bare = await signInitData(baseParams({ user: JSON.stringify({ id: 43 }) }));
    expect((await verifyTelegramInitData(bare, BOT_TOKEN, 1797000600))?.displayName).toBe('کاربر قسطم');
  });

  it('rejects tampered data, wrong bot token and malformed hash', async () => {
    const initData = await signInitData(baseParams());
    const tampered = initData.replace('ali_qa', 'evil_user');
    expect(await verifyTelegramInitData(tampered, BOT_TOKEN, 1797000600)).toBeNull();
    expect(await verifyTelegramInitData(initData, 'other-bot-token', 1797000600)).toBeNull();
    expect(await verifyTelegramInitData(initData.replace(/hash=.*/, 'hash=deadbeef'), BOT_TOKEN, 1797000600)).toBeNull();
    expect(await verifyTelegramInitData('', BOT_TOKEN, 1797000600)).toBeNull();
    expect(await verifyTelegramInitData(initData, '', 1797000600)).toBeNull();
  });

  it('rejects expired auth_date and far-future auth_date, allows within skew', async () => {
    const authDate = 1797000000;
    const initData = await signInitData(baseParams({ auth_date: String(authDate) }));
    // exactly 24h old is still accepted
    expect(await verifyTelegramInitData(initData, BOT_TOKEN, authDate + 86400)).not.toBeNull();
    // > 24h old is rejected
    expect(await verifyTelegramInitData(initData, BOT_TOKEN, authDate + 86401)).toBeNull();
    // 300s future clock skew allowed, 301s rejected
    expect(await verifyTelegramInitData(initData, BOT_TOKEN, authDate - 300)).not.toBeNull();
    expect(await verifyTelegramInitData(initData, BOT_TOKEN, authDate - 301)).toBeNull();
  });

  it('rejects missing required fields and invalid user JSON', async () => {
    const enc = new TextEncoder();
    const secretKey = await hmacSha256Raw(enc.encode('WebAppData'), BOT_TOKEN);
    const hashFor = async (p: Record<string, string>) => {
      const search = new URLSearchParams(p);
      const pairs: string[] = [];
      for (const [k, v] of search.entries()) pairs.push(`${k}=${v}`);
      pairs.sort();
      const hash = toHex(await hmacSha256Raw(secretKey, pairs.join('\n')));
      const signed = new URLSearchParams({ ...p, hash });
      return signed.toString();
    };

    // missing hash
    const noHash = new URLSearchParams(baseParams()).toString();
    expect(await verifyTelegramInitData(noHash, BOT_TOKEN, 1797000600)).toBeNull();

    // missing auth_date
    expect(await verifyTelegramInitData(await hashFor({ user: baseParams().user }), BOT_TOKEN, 1797000600)).toBeNull();

    // missing user
    expect(
      await verifyTelegramInitData(await hashFor({ auth_date: '1797000000' }), BOT_TOKEN, 1797000600)
    ).toBeNull();

    // user JSON without numeric id
    const noId = await hashFor({
      auth_date: '1797000000',
      user: JSON.stringify({ username: 'nobody' }),
    });
    expect(await verifyTelegramInitData(noId, BOT_TOKEN, 1797000600)).toBeNull();

    // user not JSON
    const badJson = await hashFor({ auth_date: '1797000000', user: 'not-json' });
    expect(await verifyTelegramInitData(badJson, BOT_TOKEN, 1797000600)).toBeNull();

    // non-numeric auth_date
    const badDate = await hashFor({ ...baseParams(), auth_date: 'not-a-number' });
    expect(await verifyTelegramInitData(badDate, BOT_TOKEN, 1797000600)).toBeNull();
  });
});
