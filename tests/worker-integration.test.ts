import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hmacSha256Raw, toHex } from '../src/worker/auth';

const ROOT = process.cwd();
const WRANGLER = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const PERSIST_STRICT = path.join(ROOT, '.wrangler', 'qa-integration-strict');
const PERSIST_DEV = path.join(ROOT, '.wrangler', 'qa-integration-dev');
let STRICT_BASE = '';
let DEV_BASE = '';
const BOT_TOKEN = 'qa-synthetic-bot-token';
const WEBHOOK_SECRET = 'qa-synthetic-webhook-secret';

const USER1_LOGIN = '1'.repeat(48);
const USER1_ICS = 'a'.repeat(32);
const ONE_TIME_TOKEN = 'e'.repeat(64);
const EXPIRED_TOKEN = 'f'.repeat(64);

interface ApiResult {
  status: number;
  headers: Headers;
  setCookie: string | null;
  cacheControl: string | null;
  text: string;
  json: any;
}

interface RequestOptions {
  base?: string;
  token?: string;
  cookie?: string;
  devUser?: number | string;
  body?: unknown;
  rawBody?: string;
  headers?: Record<string, string>;
}

async function req(method: string, pathName: string, opts: RequestOptions = {}): Promise<ApiResult> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.devUser !== undefined) headers['X-Dev-User-Id'] = String(opts.devUser);
  let body: string | undefined;
  if (opts.rawBody !== undefined) {
    body = opts.rawBody;
    headers['Content-Type'] ??= 'application/json';
  } else if (opts.body !== undefined) {
    body = JSON.stringify(opts.body);
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch((opts.base ?? STRICT_BASE) + pathName, { method, headers, body, redirect: 'manual' });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return {
    status: res.status,
    headers: res.headers,
    setCookie: res.headers.get('set-cookie'),
    cacheControl: res.headers.get('cache-control'),
    text,
    json,
  };
}

function cookiePair(setCookie: string | null): string {
  if (!setCookie) throw new Error('Missing Set-Cookie header');
  return setCookie.split(';')[0];
}

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function runWranglerSync(args: string[]): void {
  const res = spawnSync(process.execPath, [WRANGLER, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, WRANGLER_HIDE_BANNER: 'true', NO_COLOR: '1', CI: '1' },
  });
  if (res.status !== 0) {
    throw new Error(
      `wrangler ${args.join(' ')} failed with status ${res.status}\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`
    );
  }
}

async function signInitData(params: Record<string, string>, botToken = BOT_TOKEN): Promise<string> {
  const search = new URLSearchParams(params);
  const pairs: string[] = [];
  for (const [k, v] of search.entries()) {
    if (k === 'hash') continue;
    pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const enc = new TextEncoder();
  const secretKey = await hmacSha256Raw(enc.encode('WebAppData'), botToken);
  const hash = toHex(await hmacSha256Raw(secretKey, pairs.join('\n')));
  search.set('hash', hash);
  return search.toString();
}

function expectErrorEnvelope(res: ApiResult, status: number, code: string): void {
  expect(res.status).toBe(status);
  expect(typeof res.json?.error).toBe('string');
  expect(res.json.error.length).toBeGreaterThan(0);
  expect(res.json?.code).toBe(code);
}

interface WorkerHandle {
  child: ReturnType<typeof spawn>;
  logs: string;
  base: string;
}

const workers: WorkerHandle[] = [];

function migrateAndSeed(persistDir: string): void {
  rmSync(persistDir, { recursive: true, force: true });
  runWranglerSync([
    'd1',
    'migrations',
    'apply',
    'ghestam-db',
    '--local',
    '--config',
    'wrangler.toml',
    '--persist-to',
    persistDir,
  ]);
  runWranglerSync([
    'd1',
    'execute',
    'ghestam-db',
    '--local',
    '--config',
    'wrangler.toml',
    '--persist-to',
    persistDir,
    '--file',
    path.join('tests', 'fixtures', 'seed.sql'),
  ]);
}

async function startWorker(persistDir: string, extraVars: string[]): Promise<WorkerHandle> {
  const port = await findFreePort();
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(
    process.execPath,
    [
      WRANGLER,
      'dev',
      '--config',
      'wrangler.toml',
      '--local',
      '--ip',
      '127.0.0.1',
      '--port',
      String(port),
      '--persist-to',
      persistDir,
      ...extraVars.flatMap((v) => ['--var', v]),
      '--show-interactive-dev-session=false',
    ],
    {
      cwd: ROOT,
      env: { ...process.env, WRANGLER_HIDE_BANNER: 'true', NO_COLOR: '1', CI: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }
  );
  const handle: WorkerHandle = { child, logs: '', base };
  workers.push(handle);
  child.stdout?.on('data', (d) => {
    handle.logs += String(d);
  });
  child.stderr?.on('data', (d) => {
    handle.logs += String(d);
  });

  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`wrangler dev exited early (${child.exitCode}):\n${handle.logs}`);
    }
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) {
        const body = (await res.json().catch(() => null)) as { ok?: unknown; devAuthBypass?: unknown } | null;
        if (body?.ok === true && typeof body.devAuthBypass === 'boolean') {
          return handle;
        }
      }
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`wrangler dev did not become ready in time:\n${handle.logs}`);
}

const state: {
  bearer?: string;
  bearer2?: string;
  planInstallment?: number;
  planCheck?: number;
  planSingle?: number;
  planCustom?: number;
  receiptPlanId?: number;
  receiptInstIds?: number[];
} = {};

describe('Worker local integration (wrangler dev --local + isolated D1)', () => {
  beforeAll(async () => {
    migrateAndSeed(PERSIST_STRICT);
    migrateAndSeed(PERSIST_DEV);

    // Production-like instance: DEV_AUTH_BYPASS is NOT set.
    const strict = await startWorker(PERSIST_STRICT, [
      `BOT_TOKEN:${BOT_TOKEN}`,
      `WEBHOOK_SECRET:${WEBHOOK_SECRET}`,
      'DEV_MOCK_TELEGRAM:true',
    ]);
    STRICT_BASE = strict.base;

    // Local-dev instance with dev auth bypass enabled.
    const dev = await startWorker(PERSIST_DEV, [
      `BOT_TOKEN:${BOT_TOKEN}`,
      `WEBHOOK_SECRET:${WEBHOOK_SECRET}`,
      'DEV_MOCK_TELEGRAM:true',
      'DEV_AUTH_BYPASS:true',
    ]);
    DEV_BASE = dev.base;
  }, 150_000);

  afterAll(async () => {
    for (const worker of workers) {
      if (worker.child.pid) {
        if (process.platform === 'win32') {
          spawnSync('taskkill', ['/pid', String(worker.child.pid), '/T', '/F'], { stdio: 'ignore' });
        } else {
          worker.child.kill('SIGKILL');
        }
      }
    }
    workers.length = 0;
    await new Promise((resolve) => setTimeout(resolve, 500));
    for (const dir of [PERSIST_STRICT, PERSIST_DEV]) {
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
      } catch {
        // .wrangler is gitignored; leaving locked files is harmless
      }
    }
  }, 20_000);

  it('1. health is public; strict instance requires auth on every protected route with JSON error envelope', async () => {
    const health = await req('GET', '/api/health');
    expect(health.status).toBe(200);
    expect(health.json).toEqual({ ok: true, devAuthBypass: false });

    const devHealth = await req('GET', '/api/health', { base: DEV_BASE });
    expect(devHealth.status).toBe(200);
    expect(devHealth.json).toEqual({ ok: true, devAuthBypass: true });

    for (const [method, url] of [
      ['GET', '/api/me'],
      ['GET', '/api/plans'],
      ['GET', '/api/analytics'],
      ['POST', '/api/plans'],
      ['PATCH', '/api/plans/1'],
      ['DELETE', '/api/plans/1'],
      ['GET', '/api/plans/1'],
      ['POST', '/api/plans/1/shares'],
      ['GET', '/api/plans/1/shares'],
      ['DELETE', '/api/plans/1/shares/1'],
      ['POST', '/api/shares/some-token/accept'],
      ['PATCH', '/api/installments/1'],
      ['PATCH', '/api/settings'],
      ['POST', '/api/settings/pin'],
      ['DELETE', '/api/settings/pin'],
      ['POST', '/api/auth/verify-pin'],
      ['POST', '/api/auth/revoke'],
      ['GET', '/api/backup/export'],
      ['POST', '/api/backup/import'],
      ['POST', '/api/ics/regenerate'],
      ['POST', '/api/login-link/regenerate'],
    ] as const) {
      const res = await req(method, url, method === 'GET' || method === 'DELETE' ? {} : { body: {} });
      expectErrorEnvelope(res, 401, 'UNAUTHORIZED');
      expect(res.cacheControl).toContain('no-store');
    }

    const tokenNoAuth = await req('POST', '/api/auth/token', { body: {} });
    expectErrorEnvelope(tokenNoAuth, 401, 'UNAUTHORIZED');
  });

  it('2. dev-login/cookie auth works only with DEV_AUTH_BYPASS=true; /u/:token cookie and logout work strictly', async () => {
    // Production-like strict instance: dev-login is 404 (not enabled).
    const strictDevLogin = await req('POST', '/auth/dev-login', { body: { userId: 1 } });
    expect(strictDevLogin.status).toBe(404);

    // Production-like cookie session created by /u/:token.
    const shell = await req('GET', `/u/${USER1_LOGIN}`);
    expect(shell.status).toBe(200);
    expect(shell.setCookie).toContain('ghestam_session=');
    expect(shell.setCookie).toContain('HttpOnly');
    expect(shell.setCookie).toContain('Path=/');
    expect(shell.setCookie).toContain('SameSite=Lax');
    expect(shell.setCookie).toContain('Max-Age=');
    const strictCookie = cookiePair(shell.setCookie);

    const strictMe = await req('GET', '/api/me', { cookie: strictCookie });
    expect(strictMe.status).toBe(200);
    expect(strictMe.json.user.id).toBe(1);
    expect(strictMe.json.devAuthBypass).toBe(false);
    expect(strictMe.cacheControl).toContain('no-store');

    const strictLogout = await req('POST', '/auth/logout', { cookie: strictCookie });
    expect(strictLogout.status).toBe(200);
    expect(strictLogout.json).toEqual({ ok: true });
    expect(strictLogout.setCookie).toMatch(/Max-Age=0/);
    const strictAfterLogout = await req('GET', '/api/me', { cookie: strictCookie });
    expectErrorEnvelope(strictAfterLogout, 401, 'UNAUTHORIZED');

    // Local-dev instance with DEV_AUTH_BYPASS=true.
    const login = await req('POST', '/auth/dev-login', { base: DEV_BASE, body: { userId: 1 } });
    expect(login.status).toBe(200);
    expect(login.json.user.id).toBe(1);
    expect(login.json.user.pin_enabled).toBe(false);
    expect('pin_hash' in login.json.user).toBe(false);
    expect(login.setCookie).toContain('ghestam_session=');
    expect(login.setCookie).toContain('HttpOnly');
    expect(login.setCookie).toContain('SameSite=Lax');
    const devCookie = cookiePair(login.setCookie);

    const devMe = await req('GET', '/api/me', { base: DEV_BASE, cookie: devCookie });
    expect(devMe.status).toBe(200);
    expect(devMe.json.user.id).toBe(1);
    expect(devMe.json.devAuthBypass).toBe(true);
    expect(devMe.cacheControl).toContain('no-store');

    const missingUser = await req('POST', '/auth/dev-login', { base: DEV_BASE, body: { userId: 999999 } });
    expect(missingUser.status).toBe(404);

    const devLogout = await req('POST', '/auth/logout', { base: DEV_BASE, cookie: devCookie });
    expect(devLogout.status).toBe(200);
    expect(devLogout.json).toEqual({ ok: true });
    expect(devLogout.setCookie).toMatch(/Max-Age=0/);
    // Use a non-existent dev user id so bypass cannot mask the deleted session.
    const devAfterLogout = await req('GET', '/api/me', {
      base: DEV_BASE,
      cookie: devCookie,
      devUser: 999999,
    });
    expectErrorEnvelope(devAfterLogout, 401, 'UNAUTHORIZED');

    // Dev bypass header selects a user only when DEV_AUTH_BYPASS=true.
    const bypassUser2 = await req('GET', '/api/me', { base: DEV_BASE, devUser: 2 });
    expect(bypassUser2.status).toBe(200);
    expect(bypassUser2.json.user.id).toBe(2);
    const bypassMissing = await req('GET', '/api/me', { base: DEV_BASE, devUser: 999999 });
    expectErrorEnvelope(bypassMissing, 401, 'UNAUTHORIZED');
    // The same header has no effect on the strict instance.
    const strictBypass = await req('GET', '/api/me', { devUser: 2 });
    expectErrorEnvelope(strictBypass, 401, 'UNAUTHORIZED');
  });

  it('3. Bearer token exchange, one-time auth tokens, rotation and revocation follow the contract', async () => {
    const exchanged = await req('POST', '/api/auth/token', { body: { login_token: USER1_LOGIN } });
    expect(exchanged.status).toBe(200);
    expect(exchanged.json.token).toMatch(/^[a-f0-9]{64}$/);
    expect(exchanged.json.token_type).toBe('Bearer');
    expect(new Date(exchanged.json.expires_at).getTime()).toBeGreaterThan(Date.now());
    expect(exchanged.json.user.id).toBe(1);
    expect(exchanged.setCookie).toBeNull();
    expect(exchanged.text).not.toContain('pin_hash');
    expect(exchanged.text).not.toContain('pbkdf2');
    state.bearer = exchanged.json.token;

    const me = await req('GET', '/api/me', { token: state.bearer });
    expect(me.status).toBe(200);
    expect(me.json.user.id).toBe(1);
    expect(me.cacheControl).toContain('no-store');

    // Second user's own Bearer session (used later for ownership isolation checks).
    const exchanged2 = await req('POST', '/api/auth/token', { body: { login_token: '2'.repeat(48) } });
    expect(exchanged2.status).toBe(200);
    expect(exchanged2.json.user.id).toBe(2);
    state.bearer2 = exchanged2.json.token;

    const badFormat = await req('POST', '/api/auth/token', { body: { login_token: 'short' } });
    expectErrorEnvelope(badFormat, 400, 'INVALID_TOKEN');

    const unknownLogin = await req('POST', '/api/auth/token', { body: { login_token: '0'.repeat(48) } });
    expectErrorEnvelope(unknownLogin, 401, 'INVALID_CREDENTIALS');

    const both = await req('POST', '/api/auth/token', {
      body: { login_token: USER1_LOGIN, auth_token: ONE_TIME_TOKEN },
    });
    expectErrorEnvelope(both, 400, 'VALIDATION_ERROR');

    const oneTime = await req('POST', '/api/auth/token', { body: { auth_token: ONE_TIME_TOKEN } });
    expect(oneTime.status).toBe(200);
    expect(oneTime.json.token).toMatch(/^[a-f0-9]{64}$/);
    const replay = await req('POST', '/api/auth/token', { body: { auth_token: ONE_TIME_TOKEN } });
    expectErrorEnvelope(replay, 401, 'INVALID_CREDENTIALS');

    const expired = await req('POST', '/api/auth/token', { body: { auth_token: EXPIRED_TOKEN } });
    expectErrorEnvelope(expired, 401, 'INVALID_CREDENTIALS');

    // Empty-body rotation with existing Bearer keeps the old token valid and issues a new one.
    const rotated = await req('POST', '/api/auth/token', { token: state.bearer, body: {} });
    expect(rotated.status).toBe(200);
    expect(rotated.json.token).toMatch(/^[a-f0-9]{64}$/);
    expect(rotated.json.token).not.toBe(state.bearer);
    const oldStillWorks = await req('GET', '/api/me', { token: state.bearer });
    expect(oldStillWorks.status).toBe(200);
    const newWorks = await req('GET', '/api/me', { token: rotated.json.token });
    expect(newWorks.status).toBe(200);

    const revoke = await req('POST', '/api/auth/revoke', { token: rotated.json.token });
    expect(revoke.status).toBe(200);
    expect(revoke.json).toEqual({ ok: true });
    expect(revoke.cacheControl).toContain('no-store');
    const afterRevoke = await req('GET', '/api/me', { token: rotated.json.token });
    expectErrorEnvelope(afterRevoke, 401, 'UNAUTHORIZED');
    const secondRevoke = await req('POST', '/api/auth/revoke', { token: rotated.json.token });
    expectErrorEnvelope(secondRevoke, 401, 'UNAUTHORIZED');

    // Cookie session revocation clears the cookie and deletes the session row.
    const shell = await req('GET', `/u/${USER1_LOGIN}`);
    expect(shell.status).toBe(200);
    const cookie = cookiePair(shell.setCookie);
    const cookieRevoke = await req('POST', '/api/auth/revoke', { cookie });
    expect(cookieRevoke.status).toBe(200);
    expect(cookieRevoke.json).toEqual({ ok: true });
    expect(cookieRevoke.setCookie).toMatch(/ghestam_session=;.*Max-Age=0/);
    const cookieAfterRevoke = await req('GET', '/api/me', { cookie });
    expectErrorEnvelope(cookieAfterRevoke, 401, 'UNAUTHORIZED');
  });

  it('4. Telegram initData auth order, signed initData login, and webhook secret check', async () => {
    // Invalid X-Telegram-Init-Data must hard-fail 401 even when a valid Bearer token is present (parity rule).
    const hardFail = await req('GET', '/api/me', {
      token: state.bearer,
      headers: { 'X-Telegram-Init-Data': 'auth_date=1&user=%7B%22id%22%3A1%7D&hash=deadbeef' },
    });
    expectErrorEnvelope(hardFail, 401, 'INVALID_TELEGRAM_AUTH');
    expect(hardFail.cacheControl).toContain('no-store');

    const initData = await signInitData({
      query_id: 'QA_QUERY',
      user: JSON.stringify({ id: 777001, first_name: 'تلگرام', last_name: 'تست', username: 'tg_qa' }),
      auth_date: String(Math.floor(Date.now() / 1000)),
    });
    const tgMe = await req('GET', '/api/me', { headers: { 'X-Telegram-Init-Data': initData } });
    expect(tgMe.status).toBe(200);
    expect(tgMe.json.user.telegram_id).toBe(777001);
    expect(tgMe.json.user.name).toBe('تلگرام تست');
    expect('pin_hash' in tgMe.json.user).toBe(false);

    const webhookNoSecret = await req('POST', '/telegram/webhook', { body: {} });
    expect(webhookNoSecret.status).toBe(403);
    expect(webhookNoSecret.json).toEqual({ error: 'Forbidden' });
    const webhookWrongSecret = await req('POST', '/telegram/webhook', {
      body: {},
      headers: { 'X-Telegram-Bot-Api-Secret-Token': 'wrong-secret' },
    });
    expect(webhookWrongSecret.status).toBe(403);
    const webhookOk = await req('POST', '/telegram/webhook', {
      body: {},
      headers: { 'X-Telegram-Bot-Api-Secret-Token': WEBHOOK_SECRET },
    });
    expect(webhookOk.status).toBe(200);
    expect(webhookOk.json).toEqual({ ok: true });
  });

  it('5. creates installment, check and single plans with validation and custom remaining amounts', async () => {
    const created = await req('POST', '/api/plans', {
      token: state.bearer,
      body: {
        title: 'گوشی تست',
        next_due_date: '2026-09-23',
        provider: 'store',
        plan_type: 'installment',
        installment_count: 4,
        paid_count: 1,
        interval_months: 1,
        default_amount: 3_000_000,
        note: 'یادداشت تست',
        sayadi_id: 'S-123',
        recipient_name: 'فروشنده تست',
        payment_info: 'شماره کارت: 6037-1111\nبانک ملی',
      },
    });
    expect(created.status).toBe(201);
    expect(created.cacheControl).toContain('no-store');
    const planId = created.json.planId as number;
    expect(Number.isInteger(planId)).toBe(true);
    state.planInstallment = planId;
    const plan = created.json.plans.find((p: any) => p.id === planId);
    expect(plan).toMatchObject({
      user_id: 1,
      title: 'گوشی تست',
      provider: 'store',
      plan_type: 'installment',
      sayadi_id: 'S-123',
      recipient_name: 'فروشنده تست',
      payment_info: 'شماره کارت: 6037-1111\nبانک ملی',
      installment_count: 4,
      first_due_date: '2026-08-23',
      interval_months: 1,
      default_amount: 3_000_000,
      note: 'یادداشت تست',
      archived: false,
    });
    const installments = created.json.installments.filter((i: any) => i.plan_id === planId);
    expect(installments).toHaveLength(4);
    expect(installments.map((i: any) => i.due_date)).toEqual([
      '2026-08-23',
      '2026-09-23',
      '2026-10-23',
      '2026-11-22',
    ]);
    expect(installments.map((i: any) => i.amount)).toEqual([3_000_000, 3_000_000, 3_000_000, 3_000_000]);
    expect(installments[0].paid_at).toBeTruthy();
    expect(installments.slice(1).every((i: any) => i.paid_at === null)).toBe(true);
    for (const inst of installments) {
      expect(inst).toMatchObject({ plan_title: 'گوشی تست', provider: 'store', receipt_note: '', receipt_file_id: null });
    }

    const check = await req('POST', '/api/plans', {
      token: state.bearer,
      body: {
        title: 'چک صیادی تست',
        first_due_date: '2026-12-30',
        plan_type: 'check',
        default_amount: 5_000_000,
        sayadi_id: ' 123456 ',
        recipient_name: ' فروشنده ',
        payment_info: 'info',
      },
    });
    expect(check.status).toBe(201);
    state.planCheck = check.json.planId;
    const checkPlan = check.json.plans.find((p: any) => p.id === state.planCheck);
    expect(checkPlan).toMatchObject({
      plan_type: 'check',
      installment_count: 1,
      first_due_date: '2026-12-30',
      sayadi_id: '123456',
      recipient_name: 'فروشنده',
      payment_info: 'info',
    });
    const checkInst = check.json.installments.filter((i: any) => i.plan_id === state.planCheck);
    expect(checkInst).toHaveLength(1);
    expect(checkInst[0]).toMatchObject({ due_date: '2026-12-30', amount: 5_000_000, paid_at: null });

    const single = await req('POST', '/api/plans', {
      token: state.bearer,
      body: {
        title: 'قرض تک‌قسطی',
        next_due_date: '2027-01-15',
        plan_type: 'single',
        default_amount: 250_000,
        installment_count: 1,
        paid_count: 0,
        interval_months: 1,
      },
    });
    expect(single.status).toBe(201);
    state.planSingle = single.json.planId;
    expect(single.json.plans.find((p: any) => p.id === state.planSingle).plan_type).toBe('single');
    expect(single.json.installments.filter((i: any) => i.plan_id === state.planSingle)).toHaveLength(1);

    const custom = await req('POST', '/api/plans', {
      token: state.bearer,
      body: {
        title: 'اقساط با مبالغ متفاوت',
        next_due_date: '2026-10-01',
        installment_count: 3,
        paid_count: 0,
        default_amount: 3_000_000,
        remaining_amounts: [1_000_000, 2_000_000],
      },
    });
    expect(custom.status).toBe(201);
    state.planCustom = custom.json.planId;
    const customInst = custom.json.installments
      .filter((i: any) => i.plan_id === state.planCustom)
      .sort((a: any, b: any) => a.due_date.localeCompare(b.due_date));
    expect(customInst.map((i: any) => i.amount)).toEqual([1_000_000, 2_000_000, 3_000_000]);

    const invalidBodies: Array<Record<string, unknown>> = [
      { title: 'x', next_due_date: '2026-12-22', plan_type: 'check', default_amount: 1000, installment_count: 2 },
      { title: 'x', next_due_date: '2026-12-22', plan_type: 'check', default_amount: 1000, paid_count: 1 },
      { title: 'x', next_due_date: '2026-12-22', plan_type: 'check', default_amount: 1000, interval_months: 2 },
      { title: 'x', next_due_date: '2026-12-22', plan_type: 'single', default_amount: 1000, remaining_amounts: [500] },
      { title: 'x', next_due_date: '2026-12-22', plan_type: 'loan', default_amount: 1000 },
      { next_due_date: '2026-12-22', default_amount: 1000, installment_count: 1 },
      { title: 'x', next_due_date: '2026-02-30', default_amount: 1000, installment_count: 1 },
      { title: 'x', next_due_date: '2026-12-22', default_amount: 0, installment_count: 1 },
      { title: 'x', next_due_date: '2026-12-22', default_amount: 1000, installment_count: 0 },
      { title: 'x', next_due_date: '2026-12-22', default_amount: 1000, installment_count: 121 },
      { title: 'x', next_due_date: '2026-12-22', default_amount: 1000, installment_count: 2, paid_count: 2 },
      { title: 'x', next_due_date: '2026-12-22', default_amount: 1000, installment_count: 2, remaining_amounts: [0] },
    ];
    for (const body of invalidBodies) {
      const res = await req('POST', '/api/plans', { token: state.bearer, body });
      expectErrorEnvelope(res, 400, 'VALIDATION_ERROR');
    }
    const malformed = await req('POST', '/api/plans', { token: state.bearer, rawBody: '{not-json' });
    expectErrorEnvelope(malformed, 400, 'VALIDATION_ERROR');
  });

  it('6. patches/deletes plans, enforces ownership isolation, and cascades installments on delete', async () => {
    const patched = await req('PATCH', `/api/plans/${state.planInstallment}`, {
      token: state.bearer,
      body: {
        title: 'گوشی ویرایش‌شده',
        provider: 'digipay',
        plan_type: 'check',
        sayadi_id: 'S-999',
        recipient_name: '',
        payment_info: 'اطلاعات جدید',
        note: 'یادداشت جدید',
        archived: true,
      },
    });
    expect(patched.status).toBe(200);
    expect(patched.cacheControl).toContain('no-store');
    const updated = patched.json.plans.find((p: any) => p.id === state.planInstallment);
    expect(updated).toMatchObject({
      title: 'گوشی ویرایش‌شده',
      provider: 'digipay',
      plan_type: 'check',
      sayadi_id: 'S-999',
      recipient_name: '',
      payment_info: 'اطلاعات جدید',
      note: 'یادداشت جدید',
      archived: true,
    });
    // Archived plans sort after active ones.
    const plans: any[] = patched.json.plans;
    const archivedIdx = plans.findIndex((p) => p.archived);
    const activeAfter = plans.slice(archivedIdx + 1).some((p) => !p.archived);
    expect(archivedIdx).toBeGreaterThanOrEqual(0);
    expect(activeAfter).toBe(false);

    const badType = await req('PATCH', `/api/plans/${state.planInstallment}`, {
      token: state.bearer,
      body: { plan_type: 'bogus' },
    });
    expectErrorEnvelope(badType, 400, 'VALIDATION_ERROR');
    const badId = await req('PATCH', '/api/plans/abc', { token: state.bearer, body: { title: 'x' } });
    expectErrorEnvelope(badId, 400, 'VALIDATION_ERROR');
    const longTitle = await req('PATCH', `/api/plans/${state.planInstallment}`, {
      token: state.bearer,
      body: { title: 'x'.repeat(121) },
    });
    expectErrorEnvelope(longTitle, 400, 'VALIDATION_ERROR');
    const missing = await req('PATCH', '/api/plans/999999', { token: state.bearer, body: { title: 'x' } });
    expectErrorEnvelope(missing, 404, 'NOT_FOUND');

    // IDOR: synthetic second user cannot list or mutate user 1's plans / installments.
    const otherList = await req('GET', '/api/plans', { token: state.bearer2 });
    expect(otherList.status).toBe(200);
    const otherPlanIds = otherList.json.plans.map((p: any) => p.id);
    expect(otherPlanIds).not.toContain(state.planInstallment);
    expect(otherPlanIds).not.toContain(state.planCheck);
    expect(otherList.json.installments).toEqual([]);

    const otherPatch = await req('PATCH', `/api/plans/${state.planInstallment}`, {
      token: state.bearer2,
      body: { title: 'hacked' },
    });
    expectErrorEnvelope(otherPatch, 404, 'NOT_FOUND');
    const otherDelete = await req('DELETE', `/api/plans/${state.planInstallment}`, { token: state.bearer2 });
    expectErrorEnvelope(otherDelete, 404, 'NOT_FOUND');
    const otherInst = await req('PATCH', `/api/installments/${state.planCheck}`, {
      token: state.bearer2,
      body: { amount: 1 },
    });
    // state.planCheck is not an installment id; still must be 404 (never found/not owned)
    expectErrorEnvelope(otherInst, 404, 'NOT_FOUND');

    const listed = await req('GET', '/api/plans', { token: state.bearer });
    const customInstIds = listed.json.installments
      .filter((i: any) => i.plan_id === state.planCustom)
      .map((i: any) => i.id);
    expect(customInstIds).toHaveLength(3);

    const deleted = await req('DELETE', `/api/plans/${state.planCustom}`, { token: state.bearer });
    expect(deleted.status).toBe(200);
    expect(deleted.json.plans.some((p: any) => p.id === state.planCustom)).toBe(false);
    expect(deleted.json.installments.some((i: any) => i.plan_id === state.planCustom)).toBe(false);
    expect(deleted.json.installments.some((i: any) => customInstIds.includes(i.id))).toBe(false);

    const deleteAgain = await req('DELETE', `/api/plans/${state.planCustom}`, { token: state.bearer });
    expectErrorEnvelope(deleteAgain, 404, 'NOT_FOUND');
    const deleteBadId = await req('DELETE', '/api/plans/abc', { token: state.bearer });
    expectErrorEnvelope(deleteBadId, 400, 'VALIDATION_ERROR');
  });

  it('7. patches installments (amount/date/paid/receipt), computes completion, and validates', async () => {
    const created = await req('POST', '/api/plans', {
      token: state.bearer,
      body: {
        title: 'قسط دو مرحله‌ای',
        next_due_date: '2026-12-22',
        default_amount: 1_000_000,
        installment_count: 2,
        paid_count: 0,
      },
    });
    expect(created.status).toBe(201);
    state.receiptPlanId = created.json.planId;
    const ownInst = created.json.installments
      .filter((i: any) => i.plan_id === state.receiptPlanId)
      .sort((a: any, b: any) => a.due_date.localeCompare(b.due_date));
    expect(ownInst).toHaveLength(2);
    state.receiptInstIds = [ownInst[0].id, ownInst[1].id];
    const [firstId, secondId] = state.receiptInstIds;

    const edited = await req('PATCH', `/api/installments/${firstId}`, {
      token: state.bearer,
      body: {
        amount: 1_100_000,
        due_date: '2026-12-23',
        receipt_note: '  کد پیگیری ۱۲۳  ',
        receipt_file_id: 'file_abc',
      },
    });
    expect(edited.status).toBe(200);
    expect(edited.cacheControl).toContain('no-store');
    let first = edited.json.installments.find((i: any) => i.id === firstId);
    expect(first).toMatchObject({
      amount: 1_100_000,
      due_date: '2026-12-23',
      paid_at: null,
      receipt_note: 'کد پیگیری ۱۲۳',
      receipt_file_id: 'file_abc',
    });
    expect(edited.json.planCompleted).toBe(false);
    expect(edited.json.completedPlanTitle).toBeNull();

    const paidFirst = await req('PATCH', `/api/installments/${firstId}`, {
      token: state.bearer,
      body: { paid: true },
    });
    expect(paidFirst.status).toBe(200);
    first = paidFirst.json.installments.find((i: any) => i.id === firstId);
    expect(first.paid_at).toBeTruthy();
    expect(new Date(first.paid_at).toISOString()).toBe(first.paid_at);
    expect(paidFirst.json.planCompleted).toBe(false);

    const paidSecond = await req('PATCH', `/api/installments/${secondId}`, {
      token: state.bearer,
      body: { paid: true },
    });
    expect(paidSecond.status).toBe(200);
    expect(paidSecond.json.planCompleted).toBe(true);
    expect(paidSecond.json.completedPlanTitle).toBe('قسط دو مرحله‌ای');

    const unpaid = await req('PATCH', `/api/installments/${firstId}`, {
      token: state.bearer,
      body: { paid: false },
    });
    expect(unpaid.status).toBe(200);
    expect(unpaid.json.installments.find((i: any) => i.id === firstId).paid_at).toBeNull();
    expect(unpaid.json.planCompleted).toBe(false);

    const cleared = await req('PATCH', `/api/installments/${firstId}`, {
      token: state.bearer,
      body: { receipt_note: '', receipt_file_id: null },
    });
    expect(cleared.status).toBe(200);
    const clearedInst = cleared.json.installments.find((i: any) => i.id === firstId);
    expect(clearedInst.receipt_note).toBe('');
    expect(clearedInst.receipt_file_id).toBeNull();

    for (const body of [
      { amount: 0 },
      { amount: -5 },
      { due_date: '2026-02-30' },
      { receipt_note: 123 },
      { receipt_file_id: 123 },
    ]) {
      const res = await req('PATCH', `/api/installments/${firstId}`, { token: state.bearer, body });
      expectErrorEnvelope(res, 400, 'VALIDATION_ERROR');
    }
    const notFound = await req('PATCH', '/api/installments/999999', { token: state.bearer, body: { amount: 1 } });
    expectErrorEnvelope(notFound, 404, 'NOT_FOUND');
    const badId = await req('PATCH', '/api/installments/abc', { token: state.bearer, body: { amount: 1 } });
    expectErrorEnvelope(badId, 400, 'VALIDATION_ERROR');

    // User 2 cannot mutate user 1's installment.
    const idor = await req('PATCH', `/api/installments/${firstId}`, {
      token: state.bearer2,
      body: { amount: 1 },
    });
    expectErrorEnvelope(idor, 404, 'NOT_FOUND');
  });

  it('8. updates settings (incl. overdue_reminder) and rejects invalid values', async () => {
    const updated = await req('PATCH', '/api/settings', {
      token: state.bearer,
      body: {
        theme: 'green',
        color_mode: 'dark',
        monthly_income: 30_000_000,
        remind_days: [0, 5, 5, 40, -1, 'x'],
        remind_hour: 8,
        weekly_summary: false,
        overdue_reminder: false,
        name: 'نام تست',
      },
    });
    expect(updated.status).toBe(200);
    expect(updated.cacheControl).toContain('no-store');
    expect(updated.json.user).toMatchObject({
      theme: 'green',
      color_mode: 'dark',
      monthly_income: 30_000_000,
      remind_days: [5, 0],
      remind_hour: 8,
      weekly_summary: false,
      overdue_reminder: false,
      name: 'نام تست',
    });
    expect(updated.json.user).not.toHaveProperty('pin_hash');

    for (const body of [
      { theme: 'neon' },
      { color_mode: 'sepia' },
      { remind_hour: 24 },
      { remind_hour: -1 },
      { monthly_income: -1 },
    ]) {
      const res = await req('PATCH', '/api/settings', { token: state.bearer, body });
      expectErrorEnvelope(res, 400, 'VALIDATION_ERROR');
    }

    const nullIncome = await req('PATCH', '/api/settings', { token: state.bearer, body: { monthly_income: null } });
    expect(nullIncome.status).toBe(200);
    expect(nullIncome.json.user.monthly_income).toBeNull();
    const restore = await req('PATCH', '/api/settings', { token: state.bearer, body: { monthly_income: 30_000_000 } });
    expect(restore.status).toBe(200);
    expect(restore.json.user.monthly_income).toBe(30_000_000);
  });

  it('9. privacy PIN set/verify/change/remove flow with PIN_REQUIRED/PIN_INVALID codes', async () => {
    const before = await req('GET', '/api/me', { token: state.bearer });
    expect(before.json.user.pin_enabled).toBe(false);

    const badPin = await req('POST', '/api/settings/pin', { token: state.bearer, body: { pin: '123' } });
    expectErrorEnvelope(badPin, 400, 'VALIDATION_ERROR');

    const set = await req('POST', '/api/settings/pin', { token: state.bearer, body: { pin: '۴۸۲۱' } });
    expect(set.status).toBe(200);
    expect(set.json).toEqual({ ok: true, pin_enabled: true });
    expect(set.text).not.toContain('pin_hash');
    expect(set.text).not.toContain('pbkdf2');

    const me = await req('GET', '/api/me', { token: state.bearer });
    expect(me.json.user.pin_enabled).toBe(true);
    expect(me.text).not.toContain('pin_hash');
    expect(me.text).not.toContain('pbkdf2_sha256');

    const verify = async (pin: unknown) => {
      const res = await req('POST', '/api/auth/verify-pin', { token: state.bearer, body: { pin } });
      expect(res.status).toBe(200);
      expect(res.cacheControl).toContain('no-store');
      return res.json;
    };
    expect(await verify('4821')).toEqual({ valid: true });
    expect(await verify('۴۸۲۱')).toEqual({ valid: true });
    expect(await verify('0000')).toEqual({ valid: false });
    expect(await verify('abc')).toEqual({ valid: false });

    const changeNoCurrent = await req('POST', '/api/settings/pin', {
      token: state.bearer,
      body: { pin: '56781234' },
    });
    expectErrorEnvelope(changeNoCurrent, 403, 'PIN_REQUIRED');

    const changeWrongCurrent = await req('POST', '/api/settings/pin', {
      token: state.bearer,
      body: { pin: '56781234', current_pin: '0000' },
    });
    expectErrorEnvelope(changeWrongCurrent, 403, 'PIN_INVALID');

    const changed = await req('POST', '/api/settings/pin', {
      token: state.bearer,
      body: { pin: '۵۶۷۸۱۲۳۴', current_pin: '4821' },
    });
    expect(changed.status).toBe(200);
    expect(changed.json).toEqual({ ok: true, pin_enabled: true });
    expect(await verify('4821')).toEqual({ valid: false });
    expect(await verify('56781234')).toEqual({ valid: true });

    const delNoCurrent = await req('DELETE', '/api/settings/pin', { token: state.bearer, body: {} });
    expectErrorEnvelope(delNoCurrent, 403, 'PIN_REQUIRED');
    const delWrong = await req('DELETE', '/api/settings/pin', {
      token: state.bearer,
      body: { current_pin: '4821' },
    });
    expectErrorEnvelope(delWrong, 403, 'PIN_INVALID');
    const removed = await req('DELETE', '/api/settings/pin', {
      token: state.bearer,
      body: { current_pin: '56781234' },
    });
    expect(removed.status).toBe(200);
    expect(removed.json).toEqual({ ok: true, pin_enabled: false });
    expect(await verify('0000')).toEqual({ valid: true });

    const removedAgain = await req('DELETE', '/api/settings/pin', { token: state.bearer, body: {} });
    expect(removedAgain.status).toBe(200);
    expect(removedAgain.json).toEqual({ ok: true, pin_enabled: false });

    const meAfter = await req('GET', '/api/me', { token: state.bearer });
    expect(meAfter.json.user.pin_enabled).toBe(false);
  });

  it('10. exports backup v2 and imports v1/v2 backups additively with validation', async () => {
    const exported = await req('GET', '/api/backup/export', { token: state.bearer });
    expect(exported.status).toBe(200);
    expect(exported.cacheControl).toContain('no-store');
    expect(exported.json.version).toBe(2);
    expect(new Date(exported.json.exported_at).toISOString()).toBe(exported.json.exported_at);
    expect(exported.json.settings).toMatchObject({
      monthly_income: 30_000_000,
      remind_days: [5, 0],
      remind_hour: 8,
      weekly_summary: false,
      overdue_reminder: false,
      theme: 'green',
      color_mode: 'dark',
    });
    const beforeCount = exported.json.plans.length;
    const exportedPlan = exported.json.plans.find((p: any) => p.id === state.planInstallment);
    expect(exportedPlan).toMatchObject({
      plan_type: 'check',
      sayadi_id: 'S-999',
      recipient_name: '',
      payment_info: 'اطلاعات جدید',
      archived: true,
    });
    expect(Array.isArray(exportedPlan.installments)).toBe(true);
    expect(exportedPlan.installments.length).toBe(4);
    for (const inst of exportedPlan.installments) {
      expect(inst).toHaveProperty('due_date');
      expect(inst).toHaveProperty('amount');
      expect(inst).toHaveProperty('paid_at');
      expect(inst).toHaveProperty('receipt_note');
      expect(inst).toHaveProperty('receipt_file_id');
    }

    const v1 = await req('POST', '/api/backup/import', {
      token: state.bearer,
      body: {
        version: 1,
        plans: [
          {
            title: 'بکاپ نسخه ۱',
            provider: 'store',
            installment_count: 2,
            first_due_date: '2026-11-22',
            interval_months: 1,
            default_amount: 700_000,
            installments: [
              { due_date: '2026-11-22', amount: 700_000, paid_at: null },
              { due_date: '2026-12-22', amount: 750_000, paid_at: '2026-12-01T10:00:00.000Z' },
            ],
          },
        ],
      },
    });
    expect(v1.status).toBe(200);
    expect(v1.json.importedCount).toBe(1);
    expect(v1.json.plans.length).toBe(beforeCount + 1);
    const importedV1 = v1.json.plans.find((p: any) => p.title === 'بکاپ نسخه ۱');
    expect(importedV1).toMatchObject({
      plan_type: 'installment',
      sayadi_id: '',
      recipient_name: '',
      payment_info: '',
      note: '',
      archived: false,
      first_due_date: '2026-11-22',
      default_amount: 700_000,
    });
    const v1Inst = v1.json.installments
      .filter((i: any) => i.plan_id === importedV1.id)
      .sort((a: any, b: any) => a.due_date.localeCompare(b.due_date));
    expect(v1Inst).toHaveLength(2);
    expect(v1Inst[0]).toMatchObject({ due_date: '2026-11-22', amount: 700_000, receipt_note: '', receipt_file_id: null });
    expect(v1Inst[1]).toMatchObject({
      due_date: '2026-12-22',
      amount: 750_000,
      paid_at: '2026-12-01T10:00:00.000Z',
      receipt_note: '',
      receipt_file_id: null,
    });

    const v2 = await req('POST', '/api/backup/import', {
      token: state.bearer,
      body: {
        version: 2,
        plans: [
          {
            title: 'بکاپ چک',
            plan_type: 'check',
            provider: 'other',
            first_due_date: '2026-12-30',
            default_amount: 400_000,
            installment_count: 1,
            sayadi_id: 'CHK-1',
            recipient_name: 'دریافت‌کننده',
            payment_info: 'شبا: IR00',
            installments: [
              { due_date: '2026-12-30', amount: 400_000, paid_at: null, receipt_note: 'رسید', receipt_file_id: 'photo_file_id_1' },
            ],
          },
        ],
      },
    });
    expect(v2.status).toBe(200);
    expect(v2.json.importedCount).toBe(1);
    expect(v2.json.plans.length).toBe(beforeCount + 2);
    const importedV2 = v2.json.plans.find((p: any) => p.title === 'بکاپ چک');
    expect(importedV2).toMatchObject({
      plan_type: 'check',
      sayadi_id: 'CHK-1',
      recipient_name: 'دریافت‌کننده',
      payment_info: 'شبا: IR00',
    });
    const v2Inst = v2.json.installments.filter((i: any) => i.plan_id === importedV2.id);
    expect(v2Inst).toHaveLength(1);
    expect(v2Inst[0]).toMatchObject({
      due_date: '2026-12-30',
      amount: 400_000,
      receipt_note: 'رسید',
      receipt_file_id: 'photo_file_id_1',
    });

    for (const body of [
      {},
      { plans: [] },
      { plans: Array.from({ length: 201 }, () => ({})) },
      { plans: [{ first_due_date: '2026-12-22', default_amount: 1000 }] },
      { plans: [{ title: 'x', first_due_date: 'bad', default_amount: 1000 }] },
      { plans: [{ title: 'x', first_due_date: '2026-12-22', default_amount: 0 }] },
    ]) {
      const res = await req('POST', '/api/backup/import', { token: state.bearer, body });
      expectErrorEnvelope(res, 400, 'VALIDATION_ERROR');
    }
    const malformed = await req('POST', '/api/backup/import', { token: state.bearer, rawBody: '{' });
    expectErrorEnvelope(malformed, 400, 'VALIDATION_ERROR');
  });

  it('11. regenerates ICS and permanent login tokens; /u/:token serves themed PWA shell and dynamic manifest', async () => {
    const regenerated = await req('POST', '/api/ics/regenerate', { token: state.bearer });
    expect(regenerated.status).toBe(200);
    expect(regenerated.json.ics_token).toMatch(/^[a-f0-9]{32}$/);
    const newIcs = regenerated.json.ics_token;
    expect(newIcs).not.toBe(USER1_ICS);

    const oldFeed = await req('GET', `/ics/${USER1_ICS}`);
    expect(oldFeed.status).toBe(404);
    const feed = await req('GET', `/ics/${newIcs}`);
    expect(feed.status).toBe(200);
    expect(feed.headers.get('content-type')).toContain('text/calendar');
    expect(feed.text).toContain('BEGIN:VCALENDAR');
    expect(feed.text).toContain('BEGIN:VEVENT');
    expect(feed.text).toContain('TRIGGER:-P1D');
    const feedDotIcs = await req('GET', `/ics/${newIcs}.ics`);
    expect(feedDotIcs.status).toBe(200);

    const oldShell = await req('GET', `/u/${USER1_LOGIN}`);
    expect(oldShell.status).toBe(200);
    expect(oldShell.setCookie).toMatch(/ghestam_session=.+HttpOnly/);

    const newLink = await req('POST', '/api/login-link/regenerate', { token: state.bearer });
    expect(newLink.status).toBe(200);
    expect(newLink.json.login_token).toMatch(/^[a-f0-9]{48}$/);
    const newLogin = newLink.json.login_token as string;
    expect(newLogin).not.toBe(USER1_LOGIN);

    const oldLinkAfter = await req('GET', `/u/${USER1_LOGIN}`);
    expect(oldLinkAfter.status).toBe(401);
    expect(oldLinkAfter.text).toContain('لینک ورود معتبر نیست');
    const oldLoginExchange = await req('POST', '/api/auth/token', { body: { login_token: USER1_LOGIN } });
    expectErrorEnvelope(oldLoginExchange, 401, 'INVALID_CREDENTIALS');

    const shell = await req('GET', `/u/${newLogin}`);
    expect(shell.status).toBe(200);
    expect(shell.headers.get('content-type')).toContain('text/html');
    expect(shell.cacheControl).toContain('no-store');
    expect(shell.text).toContain('<html lang="fa" dir="rtl" data-palette="green">');
    expect(shell.text).toContain(`href="/u/${newLogin}/manifest.webmanifest"`);
    expect(shell.setCookie).toContain('HttpOnly');

    const manifest = await req('GET', `/u/${newLogin}/manifest.webmanifest`);
    expect(manifest.status).toBe(200);
    expect(manifest.headers.get('content-type')).toContain('application/manifest+json');
    expect(manifest.json.start_url).toBe(`/u/${newLogin}`);
    expect(manifest.json.scope).toBe('/');
    expect(manifest.json.display).toBe('standalone');
    expect(manifest.json.dir).toBe('rtl');
    expect(manifest.json.icons).toHaveLength(2);
    // theme green + color_mode dark from settings test
    expect(manifest.json.background_color).toBe('#171816');
    expect(manifest.json.theme_color).toBe('#171816');

    const badManifest = await req('GET', '/u/not-a-token/manifest.webmanifest');
    expect(badManifest.status).toBe(404);
    const badShell = await req('GET', '/u/not-a-token');
    expect(badShell.status).toBe(401);

    const exchangeNew = await req('POST', '/api/auth/token', { body: { login_token: newLogin } });
    expect(exchangeNew.status).toBe(200);
    expect(exchangeNew.json.token).toMatch(/^[a-f0-9]{64}$/);
  });

  it('12. QA-01/02: backup import is atomic and validates version, installments and paid_at', async () => {
    const before = await req('GET', '/api/plans', { token: state.bearer });
    expect(before.status).toBe(200);
    const plansBefore = before.json.plans.length;
    const instBefore = before.json.installments.length;

    const validPlan = {
      title: 'پلن معتبر اول',
      plan_type: 'installment',
      provider: 'store',
      installment_count: 2,
      first_due_date: '2027-01-15',
      interval_months: 1,
      default_amount: 500_000,
      installments: [
        { due_date: '2027-01-15', amount: 500_000, paid_at: null },
        { due_date: '2027-02-15', amount: 500_000, paid_at: null },
      ],
    };

    // QA-01: a valid first plan followed by any invalid later plan must persist nothing.
    const invalidImports: Array<Record<string, unknown>> = [
      { version: 2, plans: [validPlan, { ...validPlan, title: '' }] },
      { version: 2, plans: [validPlan, { ...validPlan, title: '   ' }] },
      { version: 2, plans: [validPlan, { ...validPlan, title: 'x'.repeat(121) }] },
      { version: 2, plans: [validPlan, { ...validPlan, first_due_date: '2027-01-15T00:00:00Z' }] },
      { version: 2, plans: [validPlan, { ...validPlan, first_due_date: '2027-02-30' }] },
      { version: 2, plans: [validPlan, { ...validPlan, default_amount: 0 }] },
      { version: 2, plans: [validPlan, { ...validPlan, default_amount: 1.5 }] },
      { version: 2, plans: [validPlan, { ...validPlan, default_amount: true }] },
      { version: 2, plans: [validPlan, { ...validPlan, plan_type: 'bogus' }] },
      { version: 2, plans: [validPlan, { ...validPlan, installment_count: 0 }] },
      { version: 2, plans: [validPlan, { ...validPlan, installment_count: 1.5 }] },
      { version: 2, plans: [validPlan, { ...validPlan, interval_months: 13 }] },
      { version: 2, plans: [validPlan, { ...validPlan, archived: 'yes' }] },
      {
        version: 2,
        plans: [validPlan, { ...validPlan, installments: [{ due_date: 'bad-date', amount: 100 }] }],
      },
      {
        version: 2,
        plans: [validPlan, { ...validPlan, installments: [{ due_date: '2027-01-15', amount: 0 }] }],
      },
      {
        version: 2,
        plans: [validPlan, { ...validPlan, installments: [{ due_date: '2027-01-15', amount: 100.5 }] }],
      },
      {
        version: 2,
        plans: [
          validPlan,
          { ...validPlan, installments: [{ due_date: '2027-01-15', amount: 100, paid_at: 'not-a-timestamp' }] },
        ],
      },
      {
        version: 2,
        plans: [
          validPlan,
          { ...validPlan, installments: [{ due_date: '2027-01-15', amount: 100, paid_at: 1700000000000 }] },
        ],
      },
      { version: 2, plans: [validPlan, { ...validPlan, installments: 'not-array' }] },
      { version: 2, plans: [validPlan, { ...validPlan, installments: [null] }] },
      {
        version: 2,
        plans: [
          validPlan,
          { ...validPlan, installments: [{ due_date: '2027-01-15', amount: 100, receipt_note: 123 }] },
        ],
      },
      {
        version: 2,
        plans: [
          validPlan,
          { ...validPlan, installments: [{ due_date: '2027-01-15', amount: 100, receipt_file_id: 123 }] },
        ],
      },
      { version: 2, plans: [validPlan, null] },
      { version: 2, plans: [validPlan, 'not-a-plan'] },
    ];
    for (const body of invalidImports) {
      const res = await req('POST', '/api/backup/import', { token: state.bearer, body });
      expectErrorEnvelope(res, 400, 'VALIDATION_ERROR');
      expect(res.cacheControl).toContain('no-store');
      const after = await req('GET', '/api/plans', { token: state.bearer });
      expect(after.json.plans.length).toBe(plansBefore);
      expect(after.json.installments.length).toBe(instBefore);
      expect(after.json.plans.some((p: any) => p.title === 'پلن معتبر اول')).toBe(false);
    }

    // QA-02: version must be exactly numeric 1 or 2.
    for (const version of [undefined, 0, 3, 99, '2', null]) {
      const payload: Record<string, unknown> = {
        plans: [{ title: 'نسخه نامعتبر', first_due_date: '2027-01-15', default_amount: 1000 }],
      };
      if (version !== undefined) payload.version = version;
      const res = await req('POST', '/api/backup/import', { token: state.bearer, body: payload });
      expectErrorEnvelope(res, 400, 'VALIDATION_ERROR');
      const after = await req('GET', '/api/plans', { token: state.bearer });
      expect(after.json.plans.length).toBe(plansBefore);
      expect(after.json.installments.length).toBe(instBefore);
    }

    // Malformed JSON / null / array bodies are rejected before writes.
    for (const rawBody of ['{bad-json', 'null', '[]', '123']) {
      const res = await req('POST', '/api/backup/import', { token: state.bearer, rawBody });
      expectErrorEnvelope(res, 400, 'VALIDATION_ERROR');
      const after = await req('GET', '/api/plans', { token: state.bearer });
      expect(after.json.plans.length).toBe(plansBefore);
    }

    // Valid v1 import with legacy SQLite paid_at values is normalized to ISO-8601 UTC.
    const v1 = await req('POST', '/api/backup/import', {
      token: state.bearer,
      body: {
        version: 1,
        plans: [
          {
            title: 'بکاپ v1 با تاریخ قدیمی',
            first_due_date: '2027-03-01',
            default_amount: 250_000,
            installment_count: 2,
            installments: [
              { due_date: '2027-03-01', amount: 250_000, paid_at: '2027-03-01 08:30:00' },
              { due_date: '2027-03-01', amount: 250_000, paid_at: null },
            ],
          },
        ],
      },
    });
    expect(v1.status).toBe(200);
    expect(v1.json.importedCount).toBe(1);
    const v1Plan = v1.json.plans.find((p: any) => p.title === 'بکاپ v1 با تاریخ قدیمی');
    expect(v1Plan).toMatchObject({
      plan_type: 'installment',
      sayadi_id: '',
      recipient_name: '',
      payment_info: '',
      note: '',
      archived: false,
    });
    const v1Inst = v1.json.installments
      .filter((i: any) => i.plan_id === v1Plan.id)
      .sort((a: any, b: any) => a.due_date.localeCompare(b.due_date) || a.id - b.id);
    expect(v1Inst.map((i: any) => i.paid_at)).toEqual(['2027-03-01T08:30:00.000Z', null]);

    // Valid v2 import still works, preserving v2 fields and receipt fields.
    const v2 = await req('POST', '/api/backup/import', {
      token: state.bearer,
      body: {
        version: 2,
        plans: [
          {
            title: 'بکاپ v2 معتبر',
            plan_type: 'single',
            provider: 'other',
            first_due_date: '2027-05-05',
            default_amount: 900_000,
            installment_count: 1,
            note: 'یادداشت v2',
            payment_info: 'کارت تست',
            installments: [
              {
                due_date: '2027-05-05',
                amount: 900_000,
                paid_at: '2027-05-04T12:00:00Z',
                receipt_note: 'رسید',
                receipt_file_id: 'file_1',
              },
            ],
          },
        ],
      },
    });
    expect(v2.status).toBe(200);
    expect(v2.json.importedCount).toBe(1);
    const v2Plan = v2.json.plans.find((p: any) => p.title === 'بکاپ v2 معتبر');
    expect(v2Plan).toMatchObject({
      plan_type: 'single',
      note: 'یادداشت v2',
      payment_info: 'کارت تست',
      default_amount: 900_000,
    });
    const v2Inst = v2.json.installments.filter((i: any) => i.plan_id === v2Plan.id);
    expect(v2Inst).toHaveLength(1);
    expect(v2Inst[0]).toMatchObject({
      due_date: '2027-05-05',
      amount: 900_000,
      paid_at: '2027-05-04T12:00:00.000Z',
      receipt_note: 'رسید',
      receipt_file_id: 'file_1',
    });

    const finalList = await req('GET', '/api/plans', { token: state.bearer });
    expect(finalList.json.plans.length).toBe(plansBefore + 2);
  }, 30_000);

  it('13. QA-03: PATCH endpoints reject malformed JSON, null, array and primitive bodies with 400 VALIDATION_ERROR', async () => {
    const listBefore = await req('GET', '/api/plans', { token: state.bearer });
    const meBefore = await req('GET', '/api/me', { token: state.bearer });
    const instId = state.receiptInstIds?.[0];
    expect(instId).toBeGreaterThan(0);

    for (const rawBody of ['{bad-json', 'null', '[]', '"text"', '123', 'true', '']) {
      for (const [method, url] of [
        ['PATCH', `/api/plans/${state.planInstallment}`],
        ['PATCH', `/api/installments/${instId}`],
        ['PATCH', '/api/settings'],
      ] as const) {
        const res = await req(method, url, { token: state.bearer, rawBody });
        expectErrorEnvelope(res, 400, 'VALIDATION_ERROR');
        expect(res.headers.get('content-type') ?? '').toContain('application/json');
        expect(res.cacheControl).toContain('no-store');
      }
    }

    for (const rawBody of ['null', '[]', '123']) {
      const res = await req('POST', '/api/plans', { token: state.bearer, rawBody });
      expectErrorEnvelope(res, 400, 'VALIDATION_ERROR');
    }

    // Failed bodies must not mutate any state.
    const listAfter = await req('GET', '/api/plans', { token: state.bearer });
    const meAfter = await req('GET', '/api/me', { token: state.bearer });
    expect(listAfter.json).toEqual(listBefore.json);
    expect(meAfter.json).toEqual(meBefore.json);
  }, 30_000);

  it('14. QA-04: PATCH settings/plans reject strict scalar violations; remind_days legacy filtering stays documented', async () => {
    const meBefore = await req('GET', '/api/me', { token: state.bearer });
    const badSettings: Array<Record<string, unknown>> = [
      { name: '' },
      { name: '   ' },
      { name: 123 },
      { name: null },
      { name: true },
      { remind_days: '1,2' },
      { remind_days: 5 },
      { remind_days: { a: 1 } },
      { remind_days: null },
      { weekly_summary: 'yes' },
      { weekly_summary: 1 },
      { weekly_summary: null },
      { overdue_reminder: 0 },
      { overdue_reminder: 'true' },
      { overdue_reminder: null },
      { monthly_income: '1000' },
      { monthly_income: true },
      { monthly_income: 1.5 },
    ];
    for (const body of badSettings) {
      const res = await req('PATCH', '/api/settings', { token: state.bearer, body });
      expectErrorEnvelope(res, 400, 'VALIDATION_ERROR');
      expect(res.cacheControl).toContain('no-store');
    }
    const meAfterRejects = await req('GET', '/api/me', { token: state.bearer });
    expect(meAfterRejects.json).toEqual(meBefore.json);

    const plansBefore = await req('GET', '/api/plans', { token: state.bearer });
    const badPlans: Array<Record<string, unknown>> = [
      { title: '' },
      { title: '   ' },
      { title: 123 },
      { title: null },
      { archived: 'yes' },
      { archived: 1 },
      { archived: null },
      { note: 123 },
      { note: null },
      { sayadi_id: 123 },
      { recipient_name: 123 },
      { payment_info: 123 },
      { plan_type: 123 },
    ];
    for (const body of badPlans) {
      const res = await req('PATCH', `/api/plans/${state.planInstallment}`, { token: state.bearer, body });
      expectErrorEnvelope(res, 400, 'VALIDATION_ERROR');
      expect(res.cacheControl).toContain('no-store');
    }
    const plansAfter = await req('GET', '/api/plans', { token: state.bearer });
    expect(plansAfter.json).toEqual(plansBefore.json);

    // Legacy parity documented in contract §5.7: invalid remind_days entries are filtered, duplicates deduped, sorted desc.
    const filtered = await req('PATCH', '/api/settings', {
      token: state.bearer,
      body: { remind_days: [0, 5, 5, 40, -1, 'x'] },
    });
    expect(filtered.status).toBe(200);
    expect(filtered.json.user.remind_days).toEqual([5, 0]);
  }, 30_000);

  it('15. QA-05: unmatched /api/* and wrong methods return JSON 404 NOT_FOUND with no-store; auth token responses no-store', async () => {
    const before = await req('GET', '/api/plans', { token: state.bearer });
    const probes: Array<[string, string, unknown?]> = [
      ['GET', '/api/does-not-exist'],
      ['GET', '/api/plans/1/unknown'],
      ['GET', '/api/settings'],
      ['PUT', '/api/plans/1', { title: 'x' }],
      ['PATCH', '/api/me', { name: 'x' }],
      ['POST', '/api/me', {}],
      ['DELETE', '/api/me'],
      ['POST', '/api/installments/1'],
      ['GET', '/api/plans/1/unknown'],
    ];
    for (const [method, url, body] of probes) {
      const res = await req(method, url, {
        token: state.bearer,
        ...(body !== undefined ? { body } : {}),
      });
      expectErrorEnvelope(res, 404, 'NOT_FOUND');
      expect(res.headers.get('content-type') ?? '').toContain('application/json');
      expect(res.cacheControl).toContain('no-store');
      expect(res.text).not.toContain('<!doctype html>');
      expect(res.text).not.toContain('<html');
    }

    // Unauthenticated unmatched /api/* still fails auth first.
    const unauth = await req('GET', '/api/does-not-exist');
    expectErrorEnvelope(unauth, 401, 'UNAUTHORIZED');
    expect(unauth.cacheControl).toContain('no-store');

    // Matching API data must be untouched by rejected wrong-method requests.
    const after = await req('GET', '/api/plans', { token: state.bearer });
    expect(after.json).toEqual(before.json);

    // Non-API routes keep the SPA fallback (not JSON, not 404).
    const spa = await req('GET', '/some-spa-route');
    expect(spa.status).toBe(200);
    expect(spa.headers.get('content-type') ?? '').toContain('text/html');
    expect(spa.text).toContain('<html');

    // /api/auth/token responses (success and failures) carry Cache-Control: no-store.
    const tokenOk = await req('POST', '/api/auth/token', { token: state.bearer, body: {} });
    expect(tokenOk.status).toBe(200);
    expect(tokenOk.cacheControl).toContain('no-store');
    const tokenBad = await req('POST', '/api/auth/token', { body: { login_token: 'short' } });
    expectErrorEnvelope(tokenBad, 400, 'INVALID_TOKEN');
    expect(tokenBad.cacheControl).toContain('no-store');
    const tokenNoAuth = await req('POST', '/api/auth/token', { body: {} });
    expectErrorEnvelope(tokenNoAuth, 401, 'UNAUTHORIZED');
    expect(tokenNoAuth.cacheControl).toContain('no-store');
  }, 30_000);

  it('16. QA-06: POST /api/plans enforces strict date, integer and remaining_amounts validation', async () => {
    const before = await req('GET', '/api/plans', { token: state.bearer });
    const invalidBodies: Array<Record<string, unknown>> = [
      { title: 'x', next_due_date: '2026-09-23T12:34:56Z', default_amount: 1000, installment_count: 1 },
      { title: 'x', next_due_date: '2026-09-23garbage', default_amount: 1000, installment_count: 1 },
      { title: 'x', first_due_date: '2026-09-23 ', default_amount: 1000, installment_count: 1 },
      { title: 'x', next_due_date: 20260923, default_amount: 1000, installment_count: 1 },
      { title: 'x', next_due_date: '2026-09-23', default_amount: true, installment_count: 1 },
      { title: 'x', next_due_date: '2026-09-23', default_amount: false, installment_count: 1 },
      { title: 'x', next_due_date: '2026-09-23', default_amount: '1000', installment_count: 1 },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000.5, installment_count: 1 },
      { title: 'x', next_due_date: '2026-09-23', default_amount: null, installment_count: 1 },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: true },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: '2' },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: 1.9 },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: 2, paid_count: true },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: 2, paid_count: '1' },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: 2, paid_count: 0.5 },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: 2, interval_months: true },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: 2, interval_months: '1' },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: 2, interval_months: 1.5 },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: 2, remaining_amounts: '500' },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: 2, remaining_amounts: 500 },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: 2, remaining_amounts: { 0: 500 } },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: 2, remaining_amounts: [true] },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: 2, remaining_amounts: ['500'] },
      { title: 'x', next_due_date: '2026-09-23', default_amount: 1000, installment_count: 2, remaining_amounts: [500.5] },
      { title: 'x', next_due_date: '2026-09-23', plan_type: 'check', default_amount: true },
    ];
    for (const body of invalidBodies) {
      const res = await req('POST', '/api/plans', { token: state.bearer, body });
      expectErrorEnvelope(res, 400, 'VALIDATION_ERROR');
      expect(res.cacheControl).toContain('no-store');
    }

    // PATCH /api/installments/:id also enforces strict integer/date/boolean scalars.
    const instId = state.receiptInstIds?.[0];
    expect(instId).toBeGreaterThan(0);
    for (const body of [
      { amount: true },
      { amount: '1000' },
      { amount: 100.5 },
      { due_date: '2026-12-22T00:00:00Z' },
      { due_date: '2026-12-22x' },
      { paid: 1 },
      { paid: 'true' },
    ]) {
      const res = await req('PATCH', `/api/installments/${instId}`, { token: state.bearer, body });
      expectErrorEnvelope(res, 400, 'VALIDATION_ERROR');
    }

    const after = await req('GET', '/api/plans', { token: state.bearer });
    expect(after.json).toEqual(before.json);
  }, 30_000);

  it('17. QA-07: POST /auth/link with non-string JSON token returns 400 text instead of 500', async () => {
    for (const body of [{ token: 123 }, { token: true }, { token: null }, { token: {} }, { token: [] }]) {
      const res = await req('POST', '/auth/link', { body });
      expect(res.status).toBe(400);
      expect(res.headers.get('content-type') ?? '').toContain('text/plain');
      expect(res.text).toBe('لینک ورود نامعتبر است.');
    }
    const malformed = await req('POST', '/auth/link', { rawBody: '{bad-json' });
    expect(malformed.status).toBe(400);
    expect(malformed.text).toBe('لینک ورود نامعتبر است.');

    // A valid hex string token still reaches token consumption (expired seed token -> 401, not 400/500).
    const expired = await req('POST', '/auth/link', { body: { token: 'f'.repeat(64) } });
    expect(expired.status).toBe(401);
    expect(expired.text).toContain('منقضی');
  }, 30_000);

  it('18. GET /api/analytics returns authenticated live analytics, excludes archived plans, and isolates users', async () => {
    // Unauthenticated access is rejected with the standard envelope and no-store.
    const unauth = await req('GET', '/api/analytics');
    expectErrorEnvelope(unauth, 401, 'UNAUTHORIZED');
    expect(unauth.cacheControl).toContain('no-store');

    const baseline = await req('GET', '/api/analytics', { token: state.bearer });
    expect(baseline.status).toBe(200);
    expect(baseline.cacheControl).toContain('no-store');
    expect(baseline.json.today_iso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(baseline.json.generated_at).toISOString()).toBe(baseline.json.generated_at);
    expect(baseline.json.red_month_threshold).toBe(0.5);
    expect(baseline.json.months).toHaveLength(12);
    for (const month of baseline.json.months) {
      expect(month).toMatchObject({
        month_key: expect.stringMatching(/^1\d{3}-\d{2}$/),
        jalali_year: expect.any(Number),
        jalali_month: expect.any(Number),
        total_amount: expect.any(Number),
        paid_amount: expect.any(Number),
        unpaid_amount: expect.any(Number),
        installment_count: expect.any(Number),
        is_red_month: expect.any(Boolean),
      });
      expect(['safe', 'warning', 'danger']).toContain(month.status);
      expect(month.total_amount).toBe(month.paid_amount + month.unpaid_amount);
    }
    expect(baseline.json.freedom).toMatchObject({
      is_debt_free: expect.any(Boolean),
      total_remaining_debt: expect.any(Number),
      total_paid_debt: expect.any(Number),
      days_remaining: expect.any(Number),
      progress_percent: expect.any(Number),
    });
    expect(baseline.json.freedom.total_remaining_debt + baseline.json.freedom.total_paid_debt).toBeGreaterThan(0);

    const me = await req('GET', '/api/me', { token: state.bearer });
    expect(baseline.json.monthly_income).toBe(me.json.user.monthly_income);

    // A newly created active plan is included in analytics; archiving it removes its impact.
    const probeAmount = 7_777_000;
    const createdProbe = await req('POST', '/api/plans', {
      token: state.bearer,
      body: {
        title: 'Analytics archive probe',
        next_due_date: baseline.json.today_iso,
        default_amount: probeAmount,
        installment_count: 3,
        paid_count: 0,
      },
    });
    expect(createdProbe.status).toBe(201);
    const probePlanId = createdProbe.json.planId as number;

    const withProbe = await req('GET', '/api/analytics', { token: state.bearer });
    expect(withProbe.status).toBe(200);
    expect(withProbe.json.months[0].total_amount).toBe(baseline.json.months[0].total_amount + probeAmount);
    expect(withProbe.json.freedom.total_remaining_debt).toBe(
      baseline.json.freedom.total_remaining_debt + probeAmount * 3
    );

    const archivedProbe = await req('PATCH', `/api/plans/${probePlanId}`, {
      token: state.bearer,
      body: { archived: true },
    });
    expect(archivedProbe.status).toBe(200);

    const afterArchive = await req('GET', '/api/analytics', { token: state.bearer });
    expect(afterArchive.status).toBe(200);
    expect(afterArchive.cacheControl).toContain('no-store');
    expect(afterArchive.json.months).toEqual(baseline.json.months);
    expect(afterArchive.json.freedom).toEqual(baseline.json.freedom);

    // User 2 has no plans: no cross-user leakage from user 1's active plans.
    const other = await req('GET', '/api/analytics', { token: state.bearer2 });
    expect(other.status).toBe(200);
    expect(other.cacheControl).toContain('no-store');
    expect(other.json.months).toHaveLength(12);
    expect(other.json.months.every((m: any) => m.total_amount === 0 && m.installment_count === 0)).toBe(true);
    expect(other.json.freedom).toMatchObject({
      is_debt_free: true,
      debt_free_date: null,
      days_remaining: 0,
      total_remaining_debt: 0,
      total_paid_debt: 0,
      progress_percent: 100,
      next_relief: null,
      relief_milestones: [],
    });
  }, 30_000);

  it('19. shared plans: invite validation/lifecycle, strict RBAC + IDOR matrix, token secrecy and cascade revocation', async () => {
    const ownerToken = state.bearer!;
    const viewerTokenAuth = state.bearer2!;
    const initHeaders = async (telegramId: number, firstName: string) => ({
      'X-Telegram-Init-Data': await signInitData({
        query_id: 'QA_SHARE',
        user: JSON.stringify({ id: telegramId, first_name: firstName }),
        auth_date: String(Math.floor(Date.now() / 1000)),
      }),
    });
    const editorHeaders = await initHeaders(880003, 'ادیتور');
    const strangerHeaders = await initHeaders(880004, 'غریبه');
    const editorMe = await req('GET', '/api/me', { headers: editorHeaders });
    expect(editorMe.status).toBe(200);
    const strangerMe = await req('GET', '/api/me', { headers: strangerHeaders });
    expect(strangerMe.status).toBe(200);
    const editorId = editorMe.json.user.id as number;
    const strangerId = strangerMe.json.user.id as number;

    const created = await req('POST', '/api/plans', {
      token: ownerToken,
      body: {
        title: 'پلن اشتراکی تست',
        next_due_date: '2026-12-25',
        default_amount: 2_000_000,
        installment_count: 2,
        paid_count: 0,
      },
    });
    expect(created.status).toBe(201);
    const planId = created.json.planId as number;
    const planInsts = created.json.installments.filter((i: any) => i.plan_id === planId);
    expect(planInsts).toHaveLength(2);
    const targetInstId = planInsts[0].id as number;
    const ownerPlanRow = created.json.plans.find((p: any) => p.id === planId);
    expect(ownerPlanRow).toMatchObject({ access_role: 'owner', share_ratio: 1 });

    // Invalid share inputs are rejected with 400 VALIDATION_ERROR.
    const invalidShareBodies: Array<Record<string, unknown>> = [
      { member_label: 'x', share_ratio: -0.01, role: 'viewer' },
      { member_label: 'x', share_ratio: 1.01, role: 'viewer' },
      { member_label: 'x', share_ratio: '0.5', role: 'viewer' },
      { member_label: 'x', share_ratio: true, role: 'viewer' },
      { member_label: 'x', share_ratio: 0.5, role: 'owner' },
      { member_label: 'x', share_ratio: 0.5, role: 'admin' },
      { member_label: 'x', share_ratio: 0.5, role: 123 },
      { member_label: 123, share_ratio: 0.5, role: 'viewer' },
    ];
    for (const body of invalidShareBodies) {
      const res = await req('POST', `/api/plans/${planId}/shares`, { token: ownerToken, body });
      expectErrorEnvelope(res, 400, 'VALIDATION_ERROR');
      expect(res.cacheControl).toContain('no-store');
    }
    const malformedShare = await req('POST', `/api/plans/${planId}/shares`, {
      token: ownerToken,
      rawBody: '{bad-json',
    });
    expectErrorEnvelope(malformedShare, 400, 'VALIDATION_ERROR');

    // Owner creates viewer (user 2), editor (user 3), and a duplicate viewer invite for user 2.
    const viewerShareRes = await req('POST', `/api/plans/${planId}/shares`, {
      token: ownerToken,
      body: { member_label: 'نمایش‌دهنده', share_ratio: 0.25, role: 'viewer' },
    });
    expect(viewerShareRes.status).toBe(201);
    expect(viewerShareRes.cacheControl).toContain('no-store');
    const viewerShare = viewerShareRes.json.share ?? viewerShareRes.json;
    expect(viewerShare).toMatchObject({
      plan_id: planId,
      member_user_id: null,
      member_label: 'نمایش‌دهنده',
      share_ratio: 0.25,
      role: 'viewer',
    });
    expect(typeof viewerShare.share_token).toBe('string');
    expect(viewerShare.share_token).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    expect(typeof viewerShare.share_url).toBe('string');
    expect(viewerShare.share_url).toContain(viewerShare.share_token);
    expect(new Date(viewerShare.created_at).toISOString()).toBe(viewerShare.created_at);
    const viewerShareId = viewerShare.id as number;

    const editorShareRes = await req('POST', `/api/plans/${planId}/shares`, {
      token: ownerToken,
      body: { member_label: 'ویرایشگر', share_ratio: 0.5, role: 'editor' },
    });
    expect(editorShareRes.status).toBe(201);
    const editorShare = editorShareRes.json.share ?? editorShareRes.json;
    const editorShareToken = editorShare.share_token as string;
    const editorShareId = editorShare.id as number;

    const dupShareRes = await req('POST', `/api/plans/${planId}/shares`, {
      token: ownerToken,
      body: { member_label: 'تکراری', share_ratio: 0.3, role: 'viewer' },
    });
    expect(dupShareRes.status).toBe(201);
    const dupShare = dupShareRes.json.share ?? dupShareRes.json;
    const dupShareToken = dupShare.share_token as string;
    const dupShareId = dupShare.id as number;

    // Accept lifecycle: unknown token 404, owner self-join 409, idempotent claim, conflicts.
    expectErrorEnvelope(
      await req('POST', '/api/shares/unknown-invite-token/accept', { token: viewerTokenAuth }),
      404,
      'NOT_FOUND'
    );
    expectErrorEnvelope(
      await req('POST', `/api/shares/${viewerShare.share_token}/accept`, { token: ownerToken }),
      409,
      'CONFLICT'
    );

    const claimed = await req('POST', `/api/shares/${viewerShare.share_token}/accept`, {
      token: viewerTokenAuth,
      body: { user_id: 1 },
    });
    expect(claimed.status).toBe(200);
    expect(claimed.cacheControl).toContain('no-store');
    expect(claimed.json.share.member_user_id).toBe(2);
    expect(claimed.json.share).not.toHaveProperty('share_token');
    expect(claimed.text).not.toContain(viewerShare.share_token);
    expect(claimed.json.plan).toMatchObject({
      id: planId,
      access_role: 'viewer',
      share_ratio: 0.25,
      owner_name: expect.any(String),
    });

    const reaccepted = await req('POST', `/api/shares/${viewerShare.share_token}/accept`, {
      token: viewerTokenAuth,
    });
    expect(reaccepted.status).toBe(200);
    expect(reaccepted.json.already_member).toBe(true);
    expect(reaccepted.json.share.member_user_id).toBe(2);

    expectErrorEnvelope(
      await req('POST', `/api/shares/${viewerShare.share_token}/accept`, { headers: editorHeaders }),
      409,
      'CONFLICT'
    );
    expectErrorEnvelope(
      await req('POST', `/api/shares/${dupShareToken}/accept`, { token: viewerTokenAuth }),
      409,
      'CONFLICT'
    );

    const editorClaim = await req('POST', `/api/shares/${editorShareToken}/accept`, {
      headers: editorHeaders,
    });
    expect(editorClaim.status).toBe(200);
    expect(editorClaim.json.share.member_user_id).toBe(editorId);
    expect(editorClaim.json.share).not.toHaveProperty('share_token');
    expect(editorClaim.text).not.toContain(editorShareToken);
    expect(editorClaim.json.plan).toMatchObject({
      id: planId,
      access_role: 'editor',
      share_ratio: 0.5,
      owner_name: expect.any(String),
    });

    // Owner lists shares including raw tokens; accepted member names are joined.
    const ownerShares = await req('GET', `/api/plans/${planId}/shares`, { token: ownerToken });
    expect(ownerShares.status).toBe(200);
    expect(ownerShares.cacheControl).toContain('no-store');
    expect(ownerShares.json.shares).toHaveLength(3);
    for (const share of ownerShares.json.shares) {
      expect(share.share_token).toEqual(expect.any(String));
      expect(share.share_url).toContain(share.share_token);
      expect(new Date(share.created_at).toISOString()).toBe(share.created_at);
    }
    const viewerRow = ownerShares.json.shares.find((s: any) => s.id === viewerShareId);
    expect(viewerRow.member_user_id).toBe(2);
    expect(viewerRow.member_name).toEqual(expect.any(String));
    const editorRow = ownerShares.json.shares.find((s: any) => s.id === editorShareId);
    expect(editorRow.member_user_id).toBe(editorId);

    // Viewer list/read include shared access metadata and installments without token leaks.
    const viewerPlans = await req('GET', '/api/plans', { token: viewerTokenAuth });
    expect(viewerPlans.status).toBe(200);
    const viewerSharedPlan = viewerPlans.json.plans.find((p: any) => p.id === planId);
    expect(viewerSharedPlan).toMatchObject({
      access_role: 'viewer',
      share_ratio: 0.25,
      owner_name: expect.any(String),
    });
    expect(viewerPlans.json.installments.filter((i: any) => i.plan_id === planId)).toHaveLength(2);
    expect(viewerPlans.text).not.toContain(viewerShare.share_token);
    expect(viewerPlans.text).not.toContain(editorShareToken);
    expect(viewerPlans.text).not.toContain(dupShareToken);

    // Analytics and backup export stay scoped to owned plans only for shared members.
    const viewerAnalytics = await req('GET', '/api/analytics', { token: viewerTokenAuth });
    expect(viewerAnalytics.status).toBe(200);
    expect(viewerAnalytics.json.freedom).toMatchObject({
      is_debt_free: true,
      total_remaining_debt: 0,
      total_paid_debt: 0,
    });
    const viewerBackup = await req('GET', '/api/backup/export', { token: viewerTokenAuth });
    expect(viewerBackup.status).toBe(200);
    expect(viewerBackup.json.plans.some((p: any) => p.id === planId)).toBe(false);

    const viewerGet = await req('GET', `/api/plans/${planId}`, { token: viewerTokenAuth });
    expect(viewerGet.status).toBe(200);
    expect(viewerGet.json.plan).toMatchObject({
      id: planId,
      access_role: 'viewer',
      share_ratio: 0.25,
      owner_name: expect.any(String),
    });
    expect(viewerGet.json.installments).toHaveLength(2);
    expect(viewerGet.text).not.toContain(viewerShare.share_token);

    // Viewer RBAC: read-only.
    expectErrorEnvelope(
      await req('PATCH', `/api/plans/${planId}`, { token: viewerTokenAuth, body: { title: 'hacked' } }),
      403,
      'FORBIDDEN'
    );
    expectErrorEnvelope(
      await req('DELETE', `/api/plans/${planId}`, { token: viewerTokenAuth }),
      403,
      'FORBIDDEN'
    );
    expectErrorEnvelope(
      await req('PATCH', `/api/installments/${targetInstId}`, {
        token: viewerTokenAuth,
        body: { paid: true, receipt_note: 'hacked' },
      }),
      403,
      'FORBIDDEN'
    );
    expectErrorEnvelope(
      await req('GET', `/api/plans/${planId}/shares`, { token: viewerTokenAuth }),
      403,
      'FORBIDDEN'
    );
    expectErrorEnvelope(
      await req('POST', `/api/plans/${planId}/shares`, {
        token: viewerTokenAuth,
        body: { member_label: 'x', share_ratio: 0.5, role: 'viewer' },
      }),
      403,
      'FORBIDDEN'
    );
    expectErrorEnvelope(
      await req('DELETE', `/api/plans/${planId}/shares/${dupShareId}`, { token: viewerTokenAuth }),
      403,
      'FORBIDDEN'
    );

    // Editor RBAC: can edit plan/installments, list shares without tokens, cannot manage shares/plan.
    const editorGet = await req('GET', `/api/plans/${planId}`, { headers: editorHeaders });
    expect(editorGet.status).toBe(200);
    expect(editorGet.json.plan).toMatchObject({
      id: planId,
      access_role: 'editor',
      share_ratio: 0.5,
      owner_name: expect.any(String),
    });

    const editorPatchPlan = await req('PATCH', `/api/plans/${planId}`, {
      headers: editorHeaders,
      body: { title: 'پلن اشتراکی ویرایش‌شده', note: 'ویرایش ادیتور' },
    });
    expect(editorPatchPlan.status).toBe(200);
    expect(editorPatchPlan.cacheControl).toContain('no-store');
    expect(editorPatchPlan.json.plans.find((p: any) => p.id === planId)).toMatchObject({
      title: 'پلن اشتراکی ویرایش‌شده',
      note: 'ویرایش ادیتور',
      access_role: 'editor',
    });

    const editorPatchInst = await req('PATCH', `/api/installments/${targetInstId}`, {
      headers: editorHeaders,
      body: { paid: true, receipt_note: 'رسید ادیتور' },
    });
    expect(editorPatchInst.status).toBe(200);
    const patchedInst = editorPatchInst.json.installments.find((i: any) => i.id === targetInstId);
    expect(patchedInst).toMatchObject({ receipt_note: 'رسید ادیتور' });
    expect(patchedInst.paid_at).toBeTruthy();

    // Owner observes editor changes and viewer could not mutate anything.
    const ownerGet = await req('GET', `/api/plans/${planId}`, { token: ownerToken });
    expect(ownerGet.status).toBe(200);
    expect(ownerGet.json.plan).toMatchObject({
      title: 'پلن اشتراکی ویرایش‌شده',
      note: 'ویرایش ادیتور',
      access_role: 'owner',
    });
    expect(ownerGet.json.installments.find((i: any) => i.id === targetInstId)).toMatchObject({
      paid_at: expect.any(String),
      receipt_note: 'رسید ادیتور',
    });

    const editorShares = await req('GET', `/api/plans/${planId}/shares`, { headers: editorHeaders });
    expect(editorShares.status).toBe(200);
    expect(editorShares.json.shares).toHaveLength(3);
    for (const share of editorShares.json.shares) {
      expect(share).not.toHaveProperty('share_token');
      expect(share).not.toHaveProperty('share_url');
    }
    expect(editorShares.text).not.toContain(viewerShare.share_token);
    expect(editorShares.text).not.toContain(editorShareToken);
    expect(editorShares.text).not.toContain(dupShareToken);

    expectErrorEnvelope(
      await req('POST', `/api/plans/${planId}/shares`, {
        headers: editorHeaders,
        body: { member_label: 'x', share_ratio: 0.5, role: 'viewer' },
      }),
      403,
      'FORBIDDEN'
    );
    expectErrorEnvelope(
      await req('DELETE', `/api/plans/${planId}/shares/${viewerShareId}`, { headers: editorHeaders }),
      403,
      'FORBIDDEN'
    );
    expectErrorEnvelope(
      await req('DELETE', `/api/plans/${planId}`, { headers: editorHeaders }),
      403,
      'FORBIDDEN'
    );

    // Stranger (user 4) gets 404 everywhere and sees nothing in list/read endpoints.
    const strangerPlans = await req('GET', '/api/plans', { headers: strangerHeaders });
    expect(strangerPlans.status).toBe(200);
    expect(strangerPlans.json.plans.some((p: any) => p.id === planId)).toBe(false);
    expect(strangerPlans.json.installments.some((i: any) => i.plan_id === planId)).toBe(false);
    for (const [method, url, body] of [
      ['GET', `/api/plans/${planId}`, undefined],
      ['PATCH', `/api/plans/${planId}`, { title: 'hacked' }],
      ['DELETE', `/api/plans/${planId}`, undefined],
      ['GET', `/api/plans/${planId}/shares`, undefined],
      ['POST', `/api/plans/${planId}/shares`, { member_label: 'x', share_ratio: 0.5, role: 'viewer' }],
      ['DELETE', `/api/plans/${planId}/shares/${dupShareId}`, undefined],
      ['PATCH', `/api/installments/${targetInstId}`, { amount: 1 }],
    ] as const) {
      const res = await req(method, url, {
        headers: strangerHeaders,
        ...(body !== undefined ? { body } : {}),
      });
      expectErrorEnvelope(res, 404, 'NOT_FOUND');
      expect(res.cacheControl).toContain('no-store');
    }
    expectErrorEnvelope(
      await req('POST', '/api/shares/does-not-exist/accept', { headers: strangerHeaders }),
      404,
      'NOT_FOUND'
    );

    // Owner deletes an unclaimed share; scoped deletion + 404 on missing.
    const deleteShare = await req('DELETE', `/api/plans/${planId}/shares/${dupShareId}`, {
      token: ownerToken,
    });
    expect(deleteShare.status).toBe(200);
    expect(deleteShare.json).toEqual({ ok: true });
    const sharesAfterDelete = await req('GET', `/api/plans/${planId}/shares`, { token: ownerToken });
    expect(sharesAfterDelete.json.shares.some((s: any) => s.id === dupShareId)).toBe(false);
    expectErrorEnvelope(
      await req('DELETE', `/api/plans/${planId}/shares/${dupShareId}`, { token: ownerToken }),
      404,
      'NOT_FOUND'
    );

    // Owner deletes the plan: all member access is immediately revoked.
    const deletePlan = await req('DELETE', `/api/plans/${planId}`, { token: ownerToken });
    expect(deletePlan.status).toBe(200);
    expect(deletePlan.json.plans.some((p: any) => p.id === planId)).toBe(false);
    expect(deletePlan.json.installments.some((i: any) => i.plan_id === planId)).toBe(false);

    for (const res of [
      await req('GET', `/api/plans/${planId}`, { token: viewerTokenAuth }),
      await req('GET', `/api/plans/${planId}`, { headers: editorHeaders }),
      await req('PATCH', `/api/installments/${targetInstId}`, {
        token: viewerTokenAuth,
        body: { amount: 1 },
      }),
      await req('PATCH', `/api/installments/${targetInstId}`, {
        headers: editorHeaders,
        body: { amount: 1 },
      }),
      await req('GET', `/api/plans/${planId}/shares`, { token: ownerToken }),
      await req('POST', `/api/shares/${viewerShare.share_token}/accept`, { token: viewerTokenAuth }),
    ]) {
      expectErrorEnvelope(res, 404, 'NOT_FOUND');
    }
    const viewerPlansAfter = await req('GET', '/api/plans', { token: viewerTokenAuth });
    expect(viewerPlansAfter.json.plans.some((p: any) => p.id === planId)).toBe(false);
    expect(viewerPlansAfter.json.installments.some((i: any) => i.plan_id === planId)).toBe(false);
    expect(viewerPlansAfter.text).not.toContain(viewerShare.share_token);

    void editorId;
    void strangerId;
  }, 60_000);
});
