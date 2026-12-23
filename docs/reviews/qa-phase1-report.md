# QA Phase 1 Report — Local Verification & Security Audit

- **Author:** `ghestam-qa` (QA, Testing & Security Auditor)
- **Date:** 2026-12-22 (local time, UTC+01:00)
- **Scope:** Phase 1 workstream 5 — `tests/**`, local build/typecheck/test/deploy-dry-run, fresh local D1 migrations `0001–0004` + seed, security audit, and defect reporting.
- **Verified source state:** Working tree on `main...origin/main` (no commits made; Phase 1 files are untracked pending owner commit). Final verification ran at 18:30–18:31 against `src/worker/index.ts` last modified 18:23:54, SHA-256 `90E8A211462FC4E3F75CA62BD961D185CD1BA4B37A6667DF1CE482DEC282A898` (40,153 bytes). `src/worker/index.ts` was updated during QA (an `app.onError`/`app.notFound` change landed at 18:23:54); all results below were produced **after** that change and re-checked against this hash.
- **Files created by QA only:** `tests/shared.test.ts`, `tests/pin.test.ts`, `tests/reminders.test.ts`, `tests/auth.test.ts`, `tests/messages.test.ts`, `tests/worker-integration.test.ts`, `tests/fixtures/seed.sql`, `docs/reviews/qa-phase1-report.md`.
- **No changes made to** `src/**`, `migrations/**`, `index.html`, `package.json`, configs, `docs/API_CONTRACT.md`, `docs/PHASE_PLAN.md`, or `docs/reviews/mobile-api-review.md`. No npm packages added. No commits or pushes.
- **Red lines respected:** No remote/production commands were run (only `wrangler deploy --dry-run`, `wrangler dev --local`, and `wrangler d1 ... --local`). `backup-local.sql` content was never read or printed. Only synthetic/local fixtures were used.

---

## 1. Verdict

**PASS WITH FINDINGS** — no Blocker and no security-critical vulnerability found in the Phase 1 local scope.

| Severity | Count | Summary |
|---|---|---|
| Blocker / High | 0 | — |
| Medium | 1 | `POST /api/backup/import` is non-atomic: a validation error on a later plan leaves earlier plans persisted (`QA-01`). |
| Low | 6 | Backup version/installment validation gaps (`QA-02`); PATCH malformed/null JSON handling (`QA-03`); silent-ignore validation on PATCH settings/plans (`QA-04`); M-R1 unmatched/wrong-method `/api/*` envelope gap (`QA-05`); loose plan input validation (`QA-06`); non-API `/auth/link` non-string token 500 (`QA-07`). |

All Phase 1 automated checks pass on the verified state: typecheck, build, 62 tests, `deploy:dry-run`, default local migrations, and fresh isolated local migrations `0001–0004` + seed. `QA-01` should be fixed before backup import is relied on with untrusted/hand-edited files; none of the findings blocks local Phase 1 acceptance, and the owner decides which Low findings to fix now versus accept as legacy parity (noted per finding).

---

## 2. Commands and Exact Results

Environment: Windows, Node v24.20.0, npm 11.19.0, Vitest 5.1.2, Vite 8.4.4, Wrangler 4.176.0, Hono ^4.13.27, TypeScript 7.1.2.

| Command | Exit | Result (exact key output) |
|---|---|---|
| `npm run typecheck` | 0 | `typecheck:worker` (`tsc -p tsconfig.worker.json --noEmit`) and `typecheck:web` (`tsc -p tsconfig.web.json --noEmit`) both clean, no diagnostics. |
| `npm run build` | 0 | `vite v8.4.4`; `✓ 21 modules transformed.`; `dist/index.html 1.95 kB │ gzip: 0.87 kB`; `dist/assets/index-C3iAYBVO.css 36.91 kB │ gzip: 8.13 kB`; `dist/assets/index-DLb6HkUV.js 64.87 kB │ gzip: 18.01 kB`; four Vazirmatn WOFF2 assets; `✓ built in 141ms`. |
| `npm test` | 0 | `Test Files 6 passed (6)`, `Tests 62 passed (62)`, duration `17.00s` (start 18:30:22). |
| `npm run deploy:dry-run` | 0 | `wrangler deploy --dry-run --outdir .dry-run --config wrangler.toml`; `Read 11 files from the assets directory ...\dist`; `Total Upload: 172.18 KiB / gzip: 39.90 KiB`; bindings `env.DB (ghestam-db)` D1, `env.AI` AI, `env.ASSETS` Assets, `env.APP_URL` Environment Variable; `--dry-run: exiting now.` |
| `wrangler d1 migrations apply ghestam-db --local --config wrangler.toml` (default local state) | 0 | `✅ No migrations to apply!` |
| Fresh isolated migration validation (`--persist-to .wrangler/qa-migrations-fresh` from empty dir) | 0 | `0001_init.sql` ✅ (`11 commands executed successfully`), `0002_permanent_login.sql` ✅ (`3 commands`), `0003_theme_preferences.sql` ✅ (`3 commands`), `0004_v2_upgrades.sql` ✅ (`12 commands`); re-apply → `✅ No migrations to apply!` |
| Seed into fresh isolated D1 (`d1 execute ... --file tests/fixtures/seed.sql`) | 0 | `4 commands executed successfully`; `users=2`, `auth_tokens=2`. |
| Fresh D1 schema inspection (`d1 execute ... --json`) | 0 | Migrations row order: `0001_init.sql, 0002_permanent_login.sql, 0003_theme_preferences.sql, 0004_v2_upgrades.sql`. Tables: `auth_tokens, d1_migrations, installments, plan_shares, reminders_sent, sessions, sqlite_sequence, users`. Column counts: users 16, plans 15, installments 8, plan_shares 8, sessions 4. Key v2 columns present: `users.login_token, theme, color_mode, pin_hash, overdue_reminder`; `plans.plan_type, sayadi_id, recipient_name, payment_info`; `installments.receipt_note, receipt_file_id`. |

Notes:

- The QA persist directories (`.wrangler/qa-*`) and temporary probe files were removed after verification. The default local D1 was not modified by QA beyond the read-only `migrations apply --local` no-op check.
- `dist/index.html` contains `<html lang="fa" dir="rtl">` (line 2) and `<link rel="manifest" href="/manifest.webmanifest" />` (line 15), which the `/u/:token` route rewrites in the integration test.

---

## 3. Test Inventory (`tests/**`)

`npm test` = `vitest run`, 6 test files, 62 tests, all passing.

### 3.1 Unit tests (51 tests)

| File | Tests | Coverage |
|---|---|---|
| `tests/shared.test.ts` | 15 | Jalali↔Gregorian conversions including leap Esfand 30 (1403 and 1404), day clamping, year-boundary month shifts, `addJalaliMonths` anchor-day clamping, `generateInstallmentDates` with intervals, `generateInProgressInstallments` (paid history before next due, zero-paid, interval > 1), strict ISO date validation, Jalali long/short/month-year formatting with Persian digits, month names/keys/date helpers, Tehran wall-clock date/hour/Friday detection, Persian digit conversion, Toman formatting/masking, theme/provider metadata completeness. |
| `tests/auth.test.ts` | 9 | `extractBearerToken` (case-insensitive scheme, whitespace, malformed/missing), `parseCookie` (named cookie, URI decode, trimming), `timingSafeEqualHex`, `verifyTelegramInitData` (valid HMAC signature, display-name fallbacks, tampering/wrong bot token/malformed hash, expired and far-future `auth_date` with 300 s skew allowance, missing fields/invalid user JSON). |
| `tests/pin.test.ts` | 9 | `normalizePin` (4–8 ASCII digits, Persian/Arabic-Indic digit normalization, rejection of invalid lengths/types), PBKDF2 format (`pbkdf2_sha256$100000$<salt>$<hash>`, 16-byte salt, 32-byte derived key), fresh random salt each hash, verify with ASCII/Persian digits, wrong PIN rejection, malformed stored hash returns false without throwing, `hashPin` rejects invalid PIN. |
| `tests/reminders.test.ts` | 4 | `matchReminderDaysBefore`: configured `remind_days`, paid/archived never remind, overdue suppression unless `snoozed_until === today`, snooze suppression until `snoozed_until` then treated as due that day. |
| `tests/messages.test.ts` | 14 | Quick-add parser (12-month phone with million-unit amount and month rollover, 6-month bank loan with 2 paid installments, decimal/thousand units, explicit Jalali month names, invalid/non-plan messages), reminder/completion templates, ICS text escape/date compaction, DB row mappers (`mapUserRow` never exposes `pin_hash` and derives `pin_enabled`; safe defaults for invalid optional fields; `mapPlanRow` v2 defaults/`plan_type` validation; `mapInstallmentRow` receipt fields; timestamp normalization; `randomToken` hex output). |

### 3.2 Local Worker integration (`tests/worker-integration.test.ts`, 11 tests)

Spawning a real local worker from Vitest without new packages: `spawn(process.execPath, [node_modules/wrangler/bin/wrangler.js, 'dev', '--local', ...])` on an OS-assigned free port, with two isolated D1 persist directories and two worker instances:

- **Strict instance** (production-like): `BOT_TOKEN:qa-synthetic-bot-token`, `WEBHOOK_SECRET:qa-synthetic-webhook-secret`, `DEV_MOCK_TELEGRAM:true`; **no** `DEV_AUTH_BYPASS`.
- **Dev instance**: same plus `DEV_AUTH_BYPASS:true`.
- Each instance applies migrations `0001–0004` and `tests/fixtures/seed.sql` (two synthetic users, one valid 2099 one-time auth token, one expired 2020 auth token) through the Wrangler CLI, then is terminated via `taskkill /PID <pid> /T /F` and its persist directory removed in `afterAll`.

Coverage:

1. `/api/health` public on both instances (`devAuthBypass` false/true); every protected route returns `401 {error, code:"UNAUTHORIZED"}` with `Cache-Control: no-store` on the strict instance; `POST /api/auth/token` without credentials → `401 UNAUTHORIZED`.
2. Strict instance: `POST /auth/dev-login` → 404; `/u/:token` sets HttpOnly/SameSite=Lax/Path=/ cookie, cookie auth on `/api/me`, `/auth/logout` clears cookie and deletes session, `X-Dev-User-Id` ignored. Dev instance: `dev-login` returns user + cookie (no `pin_hash`), `/api/me` shows `devAuthBypass:true`, logout invalidates session, missing user id → 404, dev bypass user selection/missing user 401.
3. Bearer exchange with `login_token` (64-hex token, `token_type:"Bearer"`, future `expires_at`, user without `pin_hash`/`pbkdf2`, no `Set-Cookie`); malformed format → `400 INVALID_TOKEN`; unknown → `401 INVALID_CREDENTIALS`; both fields → `400 VALIDATION_ERROR`; one-time `auth_token` consume + replay 401; expired `auth_token` 401; empty-body rotation with Bearer issues new token while old remains valid; Bearer revoke deletes session (second revoke 401); cookie-session revoke clears cookie and invalidates.
4. Auth order: invalid `X-Telegram-Init-Data` + valid Bearer → `401 INVALID_TELEGRAM_AUTH` hard-fail; valid signed synthetic initData upserts/authenticates Telegram user (name, telegram_id, no `pin_hash`); webhook missing/wrong secret → `403 {error:"Forbidden"}`, correct secret → `200 {ok:true}`.
5. Plan v2 create: installment with `paid_count:1` generates 4 installments (first paid, correct dates/amounts/receipt defaults, trimmed fields with newline-preserved `payment_info`); `check` and `single` generate exactly one unpaid installment; custom `remaining_amounts` applied to unpaid slots; 12 invalid bodies → `400 VALIDATION_ERROR`; malformed JSON → 400.
6. Plan PATCH (v2 fields, archived sorting after active), invalid `plan_type`/long title 400, invalid id 400, missing 404; ownership isolation with user 2 Bearer (empty list, PATCH/DELETE user 1 plan 404, PATCH user 1 installment 404); DELETE cascades installments; re-delete 404; invalid delete id 400.
7. Installment PATCH: amount/due_date/receipt_note/receipt_file_id update and trim; paid true sets ISO `paid_at`, paid false clears it; `planCompleted`/`completedPlanTitle` only when the last unpaid installment is paid; receipt clearing (`""`/`null`); invalid amount/date/receipt types 400; missing 404; invalid id 400; cross-user PATCH 404.
8. Settings PATCH: theme/color_mode/monthly_income/remind_days dedupe+sort+filter/remind_hour/weekly_summary/overdue_reminder/name update; `pin_hash` absent; invalid theme/color_mode/remind_hour/income → 400; income `null` clears and can be restored.
9. PIN lifecycle: initial `pin_enabled:false`; invalid pin 400; set with Persian digits (`۴۸۲۱`) → `{ok:true,pin_enabled:true}`, response never contains `pin_hash`/`pbkdf2`; `/api/me` shows `pin_enabled:true` without hash; verify-pin true for ASCII/Persian, false for wrong/malformed; change without current → `403 PIN_REQUIRED`, wrong current → `403 PIN_INVALID`, correct change succeeds and old PIN fails; DELETE without current → `403 PIN_REQUIRED`, wrong → `403 PIN_INVALID`, correct removes PIN, verify returns `{valid:true}` with no PIN, repeat delete idempotent `{ok:true,pin_enabled:false}`.
10. Backup export v2: `version:2`, ISO `exported_at`, settings incl. `overdue_reminder`/theme/color_mode, plans with v2 fields and nested installments incl. receipt fields. Import v1 (defaults applied) and v2 (receipt fields preserved) both additive; invalid payloads/empty plans/>200 plans/missing fields/bad dates/zero amounts/malformed JSON → `400 VALIDATION_ERROR`.
11. ICS regenerate returns 32-hex token, old ICS token 404, new feed 200 `text/calendar` with `BEGIN:VCALENDAR`/`VEVENT`/`TRIGGER:-P1D` and `.ics` suffix works; login-link regenerate returns 48-hex token, old `/u/:token` returns 401 Persian HTML and old login token 401, new `/u/:token` returns 200 `text/html` with `data-palette="green"`, rewritten manifest link, no-store, Set-Cookie; dynamic manifest returns `application/manifest+json` with `start_url`, `scope:/`, `display:standalone`, `dir:rtl`, two icons and dark theme colors; invalid manifest 404 / invalid shell 401; new login token exchanges for Bearer.

`tests/fixtures/seed.sql` contains only synthetic data: user 1 (`telegram_id/chat_id 100001`, tokens `aaaa…`/`1111…`) and user 2 (`100002`, `bbbb…`/`2222…`), plus auth tokens `eeee…` (expires 2099, unused) and `ffff…` (expires 2020).

---

## 4. Security Audit

### 4.1 Git hygiene & secrets

| Check | Evidence | Result |
|---|---|---|
| Ignored sensitive paths | `git check-ignore -v backup-local.sql .dev.vars .dev.vars.local .env .env.local .wrangler dist node_modules .dry-run coverage` matched `.gitignore` lines 2, 4–7, 11–13, 18. | PASS |
| Sensitive file in workspace | `backup-local.sql` exists at repo root (22,501 bytes) but is ignored; **contents never read**. No `.env*` or `.dev.vars*` files present. | PASS |
| Would-be-committed set | `git ls-files --others --exclude-standard` contains only project source/tooling/tests/docs groups (`.gitignore`, `docs` 3, `index.html`, `migrations` 4, `package-lock.json`, `package.json`, `public` 3, `src` 27, `tests` 7, `tsconfig*.json`, `vite.config.ts`, `wrangler.toml`); no backup/env/state/dist/node_modules files. | PASS |
| Tracked files | Only `README.md` and `index.js` are tracked (baseline repo; no Phase 1 commit made). `git status --short` shows untracked project files only; no commits/pushes by QA. | PASS |
| Secret literals in would-be-committed non-test files | Regex scan for `BOT_TOKEN`/`WEBHOOK_SECRET`/`DEV_AUTH_BYPASS`/`pin_hash` assigned literal values and long `[a-f0-9]{32,}` strings outside `tests/**` and `package-lock.json`: no matches. Full 48+/64-hex tokens appear only as clearly synthetic repeated-character fixtures in `tests/fixtures/seed.sql`/tests. | PASS |
| Production config | `wrangler.toml` `[vars]` contains only `APP_URL`; `DEV_AUTH_BYPASS` and `DEV_MOCK_TELEGRAM` are not set in config, so production defaults to bypass off and mock logging off. Secrets are not stored in `wrangler.toml`. | PASS |
| Logging of secrets | `console.*` in `src`: `index.ts:110` logs only `err.name` (no message/stack/body); `telegram-api.ts:49` logs Telegram payloads only when `mockMode` is true, which requires `DEV_MOCK_TELEGRAM === "true"` (not configured in `wrangler.toml`). No PIN/token/auth-header logging found. | PASS (with note below) |

### 4.2 Authentication, sessions, and webhook

- **Auth order** (`src/worker/auth.ts:189–234`) verified live:
  - Valid Telegram `initData` + valid Bearer (user 1) → authenticated as Telegram user `telegram_id=777002`.
  - Invalid `X-Telegram-Init-Data` + valid Bearer → `401 INVALID_TELEGRAM_AUTH` (hard-fail, no fall-through).
  - Valid Bearer (user 1) + valid cookie (user 2) → user 1; invalid Bearer + valid cookie → user 2; cookie only → user 2.
  - Strict instance: `POST /auth/dev-login` → 404 and `X-Dev-User-Id` has no effect; dev instance (`DEV_AUTH_BYPASS=true`): dev-login/bypass works for valid users and rejects missing user.
- **Telegram initData** (`src/worker/auth.ts:48–88`): HMAC-SHA256 per Telegram WebApp spec (`HMAC("WebAppData", BOT_TOKEN)` → data-check-string), timing-safe hex compare, 24 h max age, 300 s future skew, `user.id` numeric check, `auth_date` positive finite; unit tests cover tampered payloads/wrong token/expired/future skew. Live signed synthetic initData upserts the user and issues API access.
- **Bearer tokens** (`index.ts:84–93`, `auth.ts:116–157`): 32 random bytes (`crypto.getRandomValues`) → 64-hex session id stored in `sessions` with `expires_at`; lookup checks `expires_at > nowIso`. TTL 365 days; expired/unknown/revoked → 401.
- **One-time auth tokens** (`auth.ts:168–180`): consumed with a single atomic `UPDATE auth_tokens SET used_at = ? WHERE token = ? AND used_at IS NULL AND expires_at > ? RETURNING user_id`; replay → 401; expired row rejected. `/auth/link` GET only peeks validity; POST consumes.
- **Revocation** (`index.ts:400–414`): deletes current `sessionId` row, clears `ghestam_session` cookie for cookie auth, 401 when token already dead.
- **Sessions/cookies**: `buildSessionCookie` sets `Path=/; HttpOnly; SameSite=Lax; Max-Age=…` and adds `Secure` when request URL is `https://` (verified by code inspection; local HTTP tests correctly lack `Secure`). `/u/:token` and invalid `/u/:token` responses send `Referrer-Policy: no-referrer` and `Cache-Control: no-store`.
- **Login/ICS token regeneration**: `randomToken(24)` → 48-hex login token; `randomToken(16)` → 32-hex ICS token; regenerating invalidates old credentials (old `/u/:token` 401 HTML, old login token exchange 401, old `/ics/:token` 404).
- **Telegram webhook** (`telegram.ts:48–52`): missing `WEBHOOK_SECRET` config or header mismatch → `403 {error:"Forbidden"}`; matching secret → 200. Tests cover missing, wrong, and correct secret.
- **PIN** (`pin.ts`, `index.ts:826–866`): PBKDF2-SHA256, 100,000 iterations, 16-byte random per-user salt via `crypto.getRandomValues`, 256-bit derived key, format `pbkdf2_sha256$<iterations>$<salt_b64>$<hash_b64>`. Persian/Arabic-Indic digits normalized to ASCII; `^\d{4,8}$`. Verification uses constant-time byte compare, bounds iterations 1,000–2,000,000, requires salt ≥ 8 bytes and 32-byte expected key, returns false for malformed hashes. Change/remove enforce `current_pin` (`403 PIN_REQUIRED` / `403 PIN_INVALID`); delete is idempotent when no PIN; verify-pin returns `{valid:true}` when no PIN, false for malformed/incorrect PIN.
- **No PIN hash disclosure**: `mapUserRow` (`db.ts:20–53`) intentionally omits `pin_hash` and exposes only `pin_enabled`; `getUserPinHash` is server-only. Verified in unit tests and live responses for `/api/me`, `/api/auth/token`, `/auth/dev-login`, PIN endpoints (response text contains neither `pin_hash` nor `pbkdf2`).

### 4.3 Authorization / IDOR, input handling, and error envelope

- **Ownership isolation** verified live with two synthetic users: user 2's plan list excludes user 1's plans and has no installments; user 2 PATCH/DELETE on user 1 plan → `404 NOT_FOUND`; user 2 PATCH on user 1 installment → `404 NOT_FOUND`. All plan/installment queries are bound to `user.id` (direct `user_id = ?` or `INNER JOIN plans ... WHERE p.user_id = ?`); SQL uses prepared statements/parameter binding throughout; dynamic `SET` fragments come only from hard-coded column names.
- **Plan delete cascade**: test confirms deleting a plan removes its installment rows from the returned lists (FK `ON DELETE CASCADE`).
- **Error envelope** (`errors.ts`, `index.ts:108–122`): matched `/api/*` failures return `{error, code}` with the contract codes across tests. `app.onError` now returns `500 {error, code:"INTERNAL_ERROR"}` JSON for `/api/*` and plain `Internal Server Error` for non-API routes without stack/body (only error name logged). `app.notFound` returns JSON `404 NOT_FOUND` for unmatched `/api/*` when it is reached — however see `QA-05` for the catch-all behavior that prevents it in normal operation.
- **Cache-Control**: middleware wraps `/api/*` protected routes and sets `Cache-Control: no-store`; verified on `/api/me`, `/api/plans*`, `/api/installments/:id`, `/api/settings*`, `/api/auth/revoke|verify-pin`, `/api/ics/regenerate`, `/api/login-link/regenerate`, `/api/backup/*`, and 401/400/404/500 API failures. `/api/health` and `POST /api/auth/token` (registered before the middleware) have no `Cache-Control` header (`cc=null`); contract §1 only requires `no-store` on authenticated `/api/*`, so this is recorded as a hardening note, not a defect.
- **XSS / web rendering (static audit)**: `src/web/dom.ts` `esc()` escapes `& < > " '`; all user/plan/installment text interpolations in `src/web/main.ts` and `src/web/views/*.ts` pass through `esc()` or `textContent` (the only raw interpolations are numeric IDs/booleans/enums used in `data-*` attributes and `window.confirm` plain text). `innerHTML` is only assigned builder-produced HTML (`main.ts:137–154`, `jalali-field.ts:87` with numeric options). No `eval`, `new Function`, `document.write`, or `javascript:` URLs found. `localStorage` stores only `ghestam.blur`, `ghestam.palette`, `ghestam.mode` (no tokens or PINs).
- **Migrations additive**: `migrations/0001–0004*.sql` contain no `DROP`, `TRUNCATE`, `DELETE`, or `UPDATE` statements; only table/index creation, additive `ALTER TABLE ... ADD COLUMN`, and FK `ON DELETE CASCADE`/`SET NULL` clauses. Fresh isolated D1 application succeeded as listed in §2.

### 4.4 Security observations / accepted gaps (not Phase 1 defects)

1. **`POST /api/auth/token` has no `Cache-Control: no-store`** (verified `cc=null`). The response body contains a newly minted session token and `login_token`/`ics_token`; contract only requires `no-store` on authenticated `/api/*`, but adding `no-store` to this public token-issuing response is a cheap hardening improvement. Also applies to `/api/health` if desired.
2. **Rate limiting / lockout is absent by design**: `POST /api/auth/token`, `/auth/link`, and PIN verification have no throttling. This is explicitly deferred to Phase 2 (`429 TOO_MANY_ATTEMPTS` reserved, decisions D-3/D-4, contract §8). Token entropy (48 hex login, 64 hex session) is high. Accepted gap; revisit in Phase 2 hardening.
3. **Mock Telegram payload logging**: `telegram-api.ts:49` logs full Telegram method payloads when `DEV_MOCK_TELEGRAM=true`; not set in `wrangler.toml` and only enabled by tests/local dev. Keep out of production configuration.
4. **ICS text escaping (code inspection)**: `ics.ts:10–12` escapes `\`, `;`, `,`, and `\n` but not `\r`. Plan titles are trimmed and sliced, and no exploit was demonstrated; consider also escaping `\r` as defense-in-depth. Not counted as a defect.
5. **Accepted by design**: no CORS headers (contract §1); `GET /u/:token` accepts `[a-f0-9]{32,}` hex tokens via DB lookup (licenses only valid stored tokens); Telegram Mini App `initData` is replayable within its 24 h validity window per Telegram's protocol (no nonce store in Phase 1).

---

## 5. Findings / Defects (for owner; QA did not modify `src`)

> Severity scale: Blocker / High / Medium / Low. All evidence was reproduced live against the verified worker instance with synthetic seed data.

### QA-01 — Medium — `POST /api/backup/import` persists earlier plans before a later validation error (non-atomic)

- **Where:** `src/worker/index.ts:914–1000` (validation and `INSERT INTO plans` inside the same loop at `922–997`; installment `batch` per plan at `993–995`).
- **Evidence / repro:** With 9 existing plans for user 1, send `POST /api/backup/import` with `{version:2, plans:[{title:"بکاپ نیمه‌کاره", first_due_date:"2026-12-22", default_amount:1000}, {title:"", first_due_date:"2026-12-22", default_amount:1000}]}`. Response: `400 {"error":"عنوان یکی از پلن‌های بکاپ نامعتبر است.","code":"VALIDATION_ERROR"}`. A subsequent `GET /api/plans` shows `plansBefore=9`, `plansAfter=10`, and `partialPersisted=true` (the first valid plan remains). The same applies when a later plan has an invalid date/amount.
- **Expected:** Contract §3.5/§1.1: invalid import → `400 VALIDATION_ERROR` with no partial application; an additive import should apply all plans or none (validation should precede writes).
- **Actual:** Each plan is validated and inserted sequentially; the first failing plan returns 400 after earlier plans (and their installments) have already been committed.
- **Suggested fix direction:** Validate the entire payload (all plans and installments, including count limits) in a first pass before any `INSERT`; then persist validated plans. Use a deterministic batch/transaction strategy for plan+installment inserts where possible (e.g., pre-validate, then execute inserts in one `DB.batch` or compensating cleanup) so failures do not leave orphan/partial data.

### QA-02 — Low — `POST /api/backup/import` does not validate `version`, silently drops invalid installment rows, and stores unvalidated `paid_at`

- **Where:** `src/worker/index.ts:916–991` (`version` is never read; line 980 `continue` skips invalid installments; line 990 binds `i.paid_at` as any string).
- **Evidence / repro:**
  - `{plans:[{title:"بدون نسخه", first_due_date:"2026-12-22", default_amount:1000}]}` → `200`, `importedCount=1`; `version:99` → `200`, `importedCount=1`; `version:"2"` → `200`, `importedCount=1`.
  - Plan with `installments:[{due_date:"bad-date", amount:100}, {due_date:"2026-12-22", amount:500, paid_at:"not-a-timestamp"}]` → `200`, `importedCount=1`; only the valid-date row is persisted and it has `paid_at:"not-a-timestamp"`. A plan whose installments are all invalid would be imported with zero installment rows.
- **Expected:** Contract §3.5: accepts `version: 1` or `2`; §1: timestamps are ISO-8601 UTC with `Z`; invalid data should be rejected with `400 VALIDATION_ERROR` rather than silently skipped or stored malformed.
- **Actual:** Any/missing `version` is accepted (including `99`/string); invalid installment rows are silently dropped (`continue`); `paid_at` is passed through without ISO validation. (Legacy `index.js:4119–4186` had the no-version logic and `continue` behavior, but the v2 contract explicitly specifies version 1/2 acceptance and ISO timestamps.)
- **Suggested fix direction:** Validate `version === 1 || version === 2` (consider accepting only number; reject others with `400 VALIDATION_ERROR`); validate each installment's `due_date`/`amount` and ISO timestamp `paid_at` and reject the import with 400 instead of skipping rows; avoid accepting non-string `paid_at`.

### QA-03 — Low — PATCH endpoints mishandle malformed JSON and JSON `null` bodies

- **Where:** `src/worker/index.ts:600` (`PATCH /api/plans/:id`), `:685` (`PATCH /api/installments/:id`), `:756` (`PATCH /api/settings`) — all use `await c.req.json().catch(() => ({}))` and then dereference `body.*` without a null/object guard.
- **Evidence / repro (all with valid Bearer, existing plan `id=1`, installment `id=1`):**
  - `PATCH /api/plans/1` with raw body `{bad-json` → `200`, full `{plans, installments}` response, no changes.
  - `PATCH /api/installments/1` with raw body `{bad-json` → `200`, no changes.
  - `PATCH /api/settings` with raw body `{bad-json` → `200`, user unchanged.
  - Same three endpoints with raw body `null` → `500 {"error":"خطای غیرمنتظره‌ای در سرور رخ داد. لطفاً دوباره تلاش کنید.","code":"INTERNAL_ERROR"}` (TypeError dereferencing `null`; logged via `onError` as an unhandled worker error).
  - For contrast, `POST /api/plans` and `POST /api/backup/import` with `{bad-json` correctly return `400 {"error":…,"code":"VALIDATION_ERROR"}`.
- **Expected:** Contract §1.1: malformed JSON or invalid field → `400 VALIDATION_ERROR` (not 200 success and not 500 for a client syntax error). Top-level body must be a JSON object.
- **Actual:** Malformed JSON is converted to `{}` and treated as a valid no-op update (`200`); valid JSON `null` throws a `TypeError` and surfaces as `500 INTERNAL_ERROR`.
- **Suggested fix direction:** Parse with explicit `try/catch` returning `400 VALIDATION_ERROR` for parse errors; verify the parsed body is a non-null plain object (reject `null`, arrays, primitives with 400) in all three PATCH handlers (share a helper).

### QA-04 — Low — `PATCH /api/settings` and `PATCH /api/plans/:id` silently ignore invalid values and return 200

- **Where:** `src/worker/index.ts:604–623` (plan `title`/`note`/`archived`), `:774–814` (settings `name`/`remind_days`/`weekly_summary`/`overdue_reminder`).
- **Evidence / repro (valid Bearer; values compared before/after via response):**
  - `PATCH /api/settings` with `{name:""}`, `{name:"   "}`, or `{name:123}` → `200`, `name` remains `"کاربر تست یک"`.
  - `{remind_days:"1,2"}` → `200`, `remind_days` unchanged; `{remind_days:[5,"x",-1,40,5]}` → `200`, stored `[5]` (invalid entries filtered, not rejected).
  - `{weekly_summary:"yes"}` and `{overdue_reminder:0}` → `200`, unchanged.
  - Contrast: `{theme:"neon"}` → `400 VALIDATION_ERROR`.
  - `PATCH /api/plans/1` with `{title:""}`, `{title:"   "}`, `{title:123}`, `{archived:"yes"}`, `{note:123}` → `200`, plan unchanged; title > 120 chars and invalid `plan_type` correctly return `400 VALIDATION_ERROR`.
- **Expected:** Contract §5.7: "Invalid values → 400 VALIDATION_ERROR with existing messages." Contract §5.4 defines field rules (`title` non-empty trimmed string ≤120, `note` string, `archived` boolean, etc.) and 400 for invalid input.
- **Actual:** Non-matching types/empty strings/unknown booleans are silently skipped while the request returns `200` with the unchanged user/plan; invalid `remind_days` elements are filtered out instead of rejected.
- **Suggested fix direction:** Owner decision needed: either (a) enforce strict validation (return `400 VALIDATION_ERROR` when a provided field has the wrong type/range, e.g., empty `name`/`title`, non-boolean switches, non-array `remind_days`, invalid elements, non-string `note`), or (b) explicitly document the legacy lenient-ignore behavior in contract §5.4/§5.7. This behavior is identical to the legacy `index.js:3920–3932, 4042–4074`, so it may be intentional parity; the v2 contract wording currently says invalid → 400.

### QA-05 — Low — Unmatched `/api/*` GET and wrong-method requests bypass the JSON error envelope (matches mobile review M-R1)

- **Where:** `src/worker/index.ts:1002–1007` (`app.all('*')` → `ASSETS.fetch`), with `app.notFound` at `:117–122` never reached for these requests because the catch-all matches them.
- **Evidence / repro (strict instance, valid Bearer user 1):**
  - `GET /api/does-not-exist` → `200`, `Content-Type: text/html; charset=utf-8`, body begins `<!doctype html> <html lang="fa" dir="rtl">…` (SPA shell), `Cache-Control: no-store`.
  - `GET /api/plans/1` → `200` `text/html` SPA shell (same).
  - `PUT /api/plans/1` with JSON body → `405`, empty body, no `Content-Type` header.
  - `PATCH /api/me` with JSON body → `405`, empty body.
  - Unauthenticated `GET /api/does-not-exist` correctly returns `401 {"error":…,"code":"UNAUTHORIZED"}` JSON (auth middleware runs first).
- **Expected:** Contract §1 "Format: JSON UTF-8 for all `/api/*` endpoints"; §1.1 "Every failed `/api/*` request returns a JSON object with at least `error` and `code`". Mobile review M-R1 explicitly recommends a `/api/*` fallback returning `404 {code:"NOT_FOUND"}` and (optionally) a JSON 405. Note contract §6 routing-rule 1 currently documents the catch-all `ASSETS.fetch`, so this is also a contract-vs-envelope inconsistency that needs owner wording decision.
- **Actual:** Authenticated unknown GET `/api/*` paths fall through to SPA HTML (`200`), and wrong methods on valid API paths yield an empty `405` from Hono without `{error, code}`.
- **Suggested fix direction:** Register an `/api/*` fallback (after `authMiddleware`, before `app.all('*')`) returning `apiError(c, 404, 'NOT_FOUND', 'مسیر مورد نظر پیدا نشد.')`, and add a JSON 405 handler for matched `/api/*` paths; alternatively, if the current routing is intended, amend contract §1.1 to state the limitation as mobile review M-R1 proposes. Update `app.notFound` usage accordingly.

### QA-06 — Low — `POST /api/plans` accepts malformed dates and coerces non-integer/boolean numeric fields

- **Where:** `src/worker/index.ts:451` (`String(anchorDate).slice(0, 10)` before `isValidIsoDate`), `:477–505`, `:525`, `:537` (`Math.trunc(Number(...))` coercion).
- **Evidence / repro (valid Bearer):**
  - `POST /api/plans` with `next_due_date:"2026-09-23T12:34:56Z"` → `201`, `first_due_date:"2026-09-23"`; `next_due_date:"2026-09-23garbage"` → `201`, `first_due_date:"2026-09-23"`.
  - `default_amount:true` → `201`, stored `default_amount:1`.
  - `installment_count:1.9` → `201`, stored `installment_count:1`.
  - `remaining_amounts:"500"` with `installment_count:2` → `201`, both installments use `default_amount` (non-array silently ignored).
- **Expected:** Contract §1: due dates are Gregorian ISO dates `YYYY-MM-DD`; Money is integer Toman; §5.3 fields are integer with `remaining_amounts` integer[]. Strict validation should reject a date with trailing characters and non-integer/boolean values (`400 VALIDATION_ERROR`).
- **Actual:** Dates are truncated to 10 chars so trailing time/garbage is silently accepted; `Number()` + `Math.trunc` accepts booleans/decimal/string numerics and silently ignores non-array `remaining_amounts`. (Parity with legacy `index.js:3836, 3841–3844`, hence Low and potentially owner-accepted.)
- **Suggested fix direction:** Validate dates against `/^\d{4}-\d{2}-\d{2}$/` (or `typeof === 'string'` full match with strict calendar check) without slicing before validation; require `Number.isSafeInteger` on numeric JSON values (reject booleans/strings/fractions) or document numeric coercion as intentional compatibility. Apply the same strict date rule to backup import (`index.ts:927`) and reject non-array `remaining_amounts` on create.

### QA-07 — Low — `POST /auth/link` with a non-string JSON `token` returns 500 plain text

- **Where:** `src/worker/index.ts:280–293` (line 286: `token = (body?.token ?? '').trim();`). Same code existed in legacy `index.js:3754`.
- **Evidence / repro:** `POST /auth/link` with `Content-Type: application/json` and body `{"token":123}` → `500`, `Content-Type: text/plain; charset=UTF-8`, body `Internal Server Error` (TypeError: `.trim` on number). The `/auth/*` routes are non-API and outside the JSON error-envelope requirement (§1.1), but this is an unhandled client-input crash.
- **Expected:** Non-hex/non-string token should return the existing `400` text response (`لینک ورود نامعتبر است.`) without a server error.
- **Actual:** Number/boolean/object token values throw and become `500`.
- **Suggested fix direction:** Guard `typeof body?.token === 'string'` before trimming (fall back to `''` → existing 400 text branch). Also consider the same guard for the JSON `token` branch of `/auth/link` in any future refactor.

---

## 6. Unverified / Deferred Items (honest scope limits)

- **No production/remote verification:** no `wrangler deploy` (without `--dry-run`), no remote D1 migration/query, no remote secret binding check, and no `wrangler tail`/production log inspection was performed. `deploy:dry-run` verifies bundling/bindings only, not live Workers runtime limits or D1 production state.
- **No live Telegram platform test:** tests run with `DEV_MOCK_TELEGRAM:true` and synthetic HMAC-signed initData / synthetic `BOT_TOKEN` / `WEBHOOK_SECRET`. Real Bot API calls (`sendMessage`, `editMessageText`, `answerCallbackQuery`), real Telegram-issued `initData`, webhook registration, and bot command/callback flows (`/start`, `/month`, `/next`, `/link`, `paid:`, `snooze:`, `qadd:`, `qcancel`, natural-language quick-add) were **not** exercised end-to-end against a Telegram server. Unit tests cover the quick-add parser, message templates, and initData verification; the integration test only checks webhook secret gating with `{}`.
- **Cron / scheduled reminders:** the `scheduled` handler wiring (`index.ts:1016–1020`) and full `runHourlyReminders` D1/Telegram loop were not integration-tested via a real cron/workerd scheduled trigger; only `matchReminderDaysBefore` and message templates are unit-tested. `DEV_MOCK_TELEGRAM` would log payloads in local dev only.
- **Web UI runtime / browser E2E:** no browser automation or manual UI walkthrough was run. Verification covers `typecheck:web`, `vite build`, static XSS/escaping audit, and Worker-served `/u/:token`, manifest, and static asset output. Client-side interactions (quick-blur, lock screen, theme switching, PWA install/offline, Telegram WebApp SDK) are not runtime-verified.
- **Android / Phase 5 and deferred Phase 2+ features:** no Android app exists in this workspace; mobile review items (M-R1…M-R5, D-1…D-7) are contract-level and out of QA's implementation scope. `plan_shares` has a table only (no REST endpoints), receipt upload file IDs have no upload flow, offline sync metadata, Workers AI voice/SMS parsing, `/pay`, overdue-reminder automation, CORS, and PIN/API rate limiting are deferred and were not tested.
- **Backup import UI:** only the API export/import behavior was tested; the web client's file download/upload flow was not runtime-tested.
- **Legacy `index.js` parity:** full byte-for-byte parity of every legacy bot/reminder edge case was not exhaustively diffed; the verified areas are the contract-listed route behaviors and unit-covered helpers.
- **Concurrent edits:** `src/worker/index.ts` changed at 18:23:54 during QA (owner/backend edit adding `app.onError`/`app.notFound`). All final command results and probe evidence above are from the post-edit state (SHA-256 `90E8A211…A898`); any later source change requires re-running `npm test` and the relevant probes.

---

## 7. Files & Cleanup Summary

- **Created:** `tests/shared.test.ts`, `tests/pin.test.ts`, `tests/reminders.test.ts`, `tests/auth.test.ts`, `tests/messages.test.ts`, `tests/worker-integration.test.ts`, `tests/fixtures/seed.sql`, `docs/reviews/qa-phase1-report.md`.
- **Modified in owned scope:** none other than the created files above. No existing tests/docs were overwritten; `docs/reviews/mobile-api-review.md` untouched.
- **Build outputs:** `npm run build` refreshed ignored `dist/`; `npm run deploy:dry-run` wrote ignored `.dry-run/`.
- **Cleanup:** All QA-only `.wrangler/qa-*` persist directories and temporary probe/query files were removed; `.wrangler/` remaining contents are the existing shared local state. No QA worker processes remain running.
- **No commits or pushes were made.** QA-owned changes are ready for the owner to review and commit.

---

## 8. Addendum — Re-audit after owner fixes (2026-12-22, 18:40–18:48 local, UTC+01:00)

### 8.1 Verified source state & final verdict

- **Re-audit trigger:** Owner fixed QA-01..QA-07 in `src/worker/index.ts` and `src/worker/ics.ts` and updated `docs/API_CONTRACT.md` (change log 2026-12-22: strict validation, atomic import, `/api/*` JSON fallback + `no-store` on `/api/auth/token`, documented legacy `remind_days` filtering).
- **Verified source hashes (re-computed after all tests/probes):**
  - `src/worker/index.ts` — SHA-256 `AB8413502D83793CF444EC9159C11CDBEE35412354E24269D1FECCD70C51D5A5`, 50,872 bytes, modified 2026-12-22 18:39:02.
  - `src/worker/ics.ts` — SHA-256 `6E2B660DB968119777459023CE102448101E4E3BCDCFE4DC129A53157517BC90`, 2,538 bytes, modified 18:37:11.
  - `docs/API_CONTRACT.md` — SHA-256 `46E518C480552E50011FD5197D7AC03ECB862DBE6BED2B453A4699BC1284DC45`, 24,321 bytes, modified 18:39:46 (read-only by QA).
- **QA edits in this re-audit (owned scope only):** `tests/worker-integration.test.ts` (tests 12–17 appended), `tests/messages.test.ts` (ICS CR/CRLF unit test appended), `docs/reviews/qa-phase1-report.md` (this addendum). **No changes to `src/**`, `migrations/**`, `docs/API_CONTRACT.md`, `docs/PHASE_PLAN.md`, configs, or `docs/reviews/mobile-api-review.md`.** No npm installs, no commits/pushes, no remote/production commands, no secrets/`backup-local.sql` reads.
- **Final verdict: PASS — all QA-01..QA-07 findings are FIXED/VERIFIED; optional ICS CR/CRLF hardening is FIXED/VERIFIED; zero open Blocker/High/Medium/Low findings remain from the Phase 1 report.**

| Finding | Prior severity | Status | Verified fix (code + live local probe + regression test) |
|---|---|---|---|
| QA-01 | Medium | **FIXED / VERIFIED** | `POST /api/backup/import` now validates the entire payload in pass 1 before any write (index.ts:1044–1182) and persists in pass 2 with compensating cleanup of inserted plan IDs on failure (1184–1234; cascades installments). Live probe: valid first plan + invalid later plan (title/date/amount/installment/paid_at) → `400 VALIDATION_ERROR` JSON, plan/installment counts unchanged `1p/2i` after every attempt. Integration test 12 checks 24 invalid variants (plus version/body errors) and asserts counts unchanged and no partial plan stored. |
| QA-02 | Low | **FIXED / VERIFIED** | `version` must be exactly numeric `1` or `2` (index.ts:1016–1018); all installment rows validated (due_date strict ISO, positive safe-int amount, `paid_at` via `normalizeTimestampField` accepting ISO-8601 UTC or legacy SQLite `YYYY-MM-DD HH:MM:SS` normalized to `.000Z`; invalid rows rejected with 400 instead of skipped). Live probe: missing/`99`/`"2"` version → `400 VALIDATION_ERROR` (`نسخه فایل بکاپ نامعتبر است.`), invalid installment date/paid_at → `400 VALIDATION_ERROR`; valid v1 legacy `paid_at:"2027-03-01 08:30:00"` → `200`, stored `paid_at:"2027-03-01T08:30:00.000Z"`. Regression test 12 covers version values `[missing,0,3,99,"2",null]`, malformed installment rows, valid v1 normalization and valid v2 receipt fields. |
| QA-03 | Low | **FIXED / VERIFIED** | Shared `readJsonObject` helper (index.ts:105–119) used by `POST /api/plans`, `PATCH /api/plans/:id`, `PATCH /api/installments/:id`, `PATCH /api/settings`, `POST /api/backup/import`: malformed JSON → `400 VALIDATION_ERROR` `فرمت JSON درخواست نامعتبر است.`; JSON `null`/array/primitive → `400 VALIDATION_ERROR` `بدنه درخواست باید یک شیء JSON باشد.` with `Cache-Control: no-store`. Live probe verified `{bad-json`, `null`, `[]` on all three PATCH endpoints. Regression test 13 also covers primitive/empty bodies on the three PATCH endpoints, `POST /api/plans` null/array, and deep-equality no-mutation checks. |
| QA-04 | Low | **FIXED / VERIFIED** | Strict scalar validation in `PATCH /api/settings` (index.ts:856–907) and `PATCH /api/plans/:id` (662–718): empty/whitespace/non-string `name`; non-array `remind_days`; non-boolean `weekly_summary`/`overdue_reminder`; empty/non-string `title`; non-boolean `archived`; non-string `note`/`sayadi_id`/`recipient_name`/`payment_info`/`plan_type` → `400 VALIDATION_ERROR` with existing Persian messages. Legacy `remind_days` array-entry filtering preserved and documented in contract §5.7: live probe `[0,5,5,40,-1,"x"]` → `200`, `remind_days:[5,0]`. Regression test 14 covers all listed invalid scalars, verifies no state mutation on 400s, and re-asserts `[5,0]` parity. |
| QA-05 | Low | **FIXED / VERIFIED** | `app.all('/api/*')` JSON 404 fallback registered after auth middleware (index.ts:1240–1241); `Cache-Control: no-store` middleware on `/api/*` (440–444) and on `/api/auth/token` (379–382); contract §1.1/§6 updated. Live probe: authenticated `GET /api/does-not-exist`, `GET /api/plans/1`, `PUT /api/plans/1`, `PATCH /api/me` → `404 NOT_FOUND`, `application/json`, `Cache-Control: no-store`, `html=false`, Persian error `مسیر مورد نظر پیدا نشد.`; `/api/auth/token` invalid → `400 INVALID_TOKEN` with `no-store`; successful token exchange probe showed `cc=no-store`; non-API fallback still returns SPA HTML `200 text/html`. Regression test 15 covers 9 unmatched/wrong-method probes, unauthenticated unknown `/api/*` → `401 UNAUTHORIZED`, state unchanged, SPA fallback, and `/api/auth/token` success/400/401 `no-store`. |
| QA-06 | Low | **FIXED / VERIFIED** | `POST /api/plans` uses exact `isValidIsoDate` string check without slicing (index.ts:501–503), `isStrictInt` for `default_amount`/`installment_count`/`paid_count`/`interval_months`/`remaining_amounts` elements (100–103, 524–601), and requires `remaining_amounts` to be an array (591–600); `PATCH /api/installments/:id` strict integer/date/boolean checks (767–811). Live probe: `next_due_date` with time suffix or `garbage` → `400 VALIDATION_ERROR` (`فرمت تاریخ نامعتبر است.`); `default_amount:true`/`"1000"` → 400; `installment_count:1.9` → 400; `remaining_amounts:"500"` → `400 VALIDATION_ERROR` (`مبالغ سفارشی باید آرایه‌ای از اعداد صحیح باشد.`). Regression test 16 covers 25 invalid plan bodies (dates, booleans/strings/decimals, non-array/invalid remaining_amounts) plus 7 strict installment PATCH bodies and no-mutation check. |
| QA-07 | Low | **FIXED / VERIFIED** | `POST /auth/link` JSON branch guards `typeof body?.token === 'string'` before trim (index.ts:322–323); non-string/malformed JSON yields existing 400 text. Live probe: JSON `{"token":123}`, `{"token":true}`, `{"token":null}` → `400`, `Content-Type: text/plain; charset=UTF-8`, body `لینک ورود نامعتبر است.` (no 500). Regression test 17 checks number/boolean/null/object/array + malformed JSON → 400 text, and expired hex token still reaches consumption (`401` expired message, not 400/500). |
| Optional ICS hardening | Observation (not a defect) | **FIXED / VERIFIED** | `escapeIcsText` now collapses `\r\n`, `\r`, `\n` to `\n` escape (ics.ts:10–16). New unit test in `tests/messages.test.ts` asserts CRLF/CR/LF/bare-CR escaping; existing escaping behavior still passes. |

### 8.2 Re-run commands & exact evidence

Environment unchanged: Windows, Node v24.20.0, Vitest 5.1.2, Vite 8.4.4, Wrangler 4.176.0, Hono ^4.13.27, TypeScript 7.1.2.

| Command | Exit | Result (exact key output) |
|---|---|---|
| `npm run typecheck` | 0 | `typecheck:worker` and `typecheck:web` both clean, no diagnostics. |
| `npm run build` | 0 | `vite v8.4.4`; `✓ 21 modules transformed.`; `dist/index.html 1.95 kB │ gzip: 0.87 kB`; `dist/assets/index-B6cTU1sR.css 36.96 kB │ gzip: 8.14 kB`; `dist/assets/index-CCWHjsvV.js 64.87 kB │ gzip: 18.01 kB`; four Vazirmatn WOFF2 assets; `✓ built in 173ms`. |
| `npm test` | 0 | `Test Files 6 passed (6)`, `Tests 69 passed (69)`, start `18:43:10`, duration `20.19s`. Previously 62 tests; 7 regression tests added (6 integration tests 12–17 + 1 unit test). All run against real `wrangler dev --local` instances with isolated D1 persist dirs (`.wrangler/qa-integration-strict`, `.wrangler/qa-integration-dev`) and synthetic seed; strict instance has no `DEV_AUTH_BYPASS`. |
| `npm run deploy:dry-run` | 0 | `wrangler deploy --dry-run --outdir .dry-run --config wrangler.toml`; `Read 11 files from the assets directory ...\dist`; `Total Upload: 184.82 KiB / gzip: 41.32 KiB`; bindings `env.DB (ghestam-db)` D1, `env.AI` AI, `env.ASSETS` Assets, `env.APP_URL` Environment Variable; `--dry-run: exiting now.` |
| `wrangler d1 migrations apply ghestam-db --local --config wrangler.toml` (default local state) | 0 | `Resource location: local`; `✅ No migrations to apply!` (no-op check; no remote command). |
| Fresh isolated migration re-check (`--persist-to .wrangler/qa-recheck-migrations` from empty dir, then re-apply) | 0 | `0001_init.sql` ✅ (11 commands), `0002_permanent_login.sql` ✅ (3), `0003_theme_preferences.sql` ✅ (3), `0004_v2_upgrades.sql` ✅ (12); re-apply → `✅ No migrations to apply!`; QA dir removed afterwards. |
| Independent local probe script (`node <temp>\ghestam-qa-recheck-probe.mjs`, isolated `--persist-to .wrangler/qa-recheck-probes`, synthetic vars/seed, removed afterwards) | 0 | Verified all seven fixes live; key outputs in §8.3. No remote endpoint touched. |

### 8.3 Real local probe evidence (isolated fresh D1, synthetic data only)

- Auth exchange: `200`, `application/json`, `cc=no-store`, `tokenLen=64`.
- **QA-01:** `before count 1p/2i`; `POST /api/backup/import` `{version:2, plans:[validPlan, secondInvalid]}` for invalid second plan title `""`, date `"bad"`, amount `0`, installment due_date `"bad-date"`, installment `paid_at:"not-a-timestamp"` → each `400 VALIDATION_ERROR`, `application/json`, `cc=no-store`; `after=1p/2i` every time (nothing persisted).
- **QA-02:** version `undefined`, `99`, `"2"` → each `400 VALIDATION_ERROR`, error `نسخه فایل بکاپ نامعتبر است.`, `after=1p/2i`; valid v1 import with legacy SQLite `paid_at:"2027-03-01 08:30:00"` → `200`, returned `paid_at="2027-03-01T08:30:00.000Z"`.
- **QA-03:** `PATCH /api/plans/1`, `/api/installments/1`, `/api/settings` with raw `{bad-json` → `400 VALIDATION_ERROR` (`فرمت JSON درخواست نامعتبر است.`); with `null` or `[]` → `400 VALIDATION_ERROR` (`بدنه درخواست باید یک شیء JSON باشد.`); all `application/json`, `cc=no-store`.
- **QA-04:** settings `{"name":""}`, `{"name":123}`, `{"remind_days":"1,2"}`, `{"weekly_summary":"yes"}`, `{"overdue_reminder":0}` → `400 VALIDATION_ERROR` with respective Persian messages; plan `{"title":""}`, `{"title":123}`, `{"archived":"yes"}`, `{"note":123}` → `400 VALIDATION_ERROR`; valid `{"remind_days":[0,5,5,40,-1,"x"]}` → `200`, `remind_days=[5,0]`.
- **QA-05:** `GET /api/does-not-exist`, `GET /api/plans/1`, `PUT /api/plans/1`, `PATCH /api/me` → `404 NOT_FOUND`, `application/json`, `cc=no-store`, `error="مسیر مورد نظر پیدا نشد."`, `html=false`; `POST /api/auth/token {"login_token":"short"}` → `400 INVALID_TOKEN`, `cc=no-store`.
- **QA-06:** `POST /api/plans` with `next_due_date:"2026-09-23T12:34:56Z"` or `"2026-09-23garbage"` → `400 VALIDATION_ERROR` (`فرمت تاریخ نامعتبر است.`); `default_amount:true` or `"1000"` → `400 VALIDATION_ERROR` (`مبلغ قسط باید عدد صحیح بزرگ‌تر از صفر باشد.`); `installment_count:1.9` → `400 VALIDATION_ERROR` (`تعداد کل اقساط باید بین ۱ تا ۱۲۰ باشد.`); `remaining_amounts:"500"` → `400 VALIDATION_ERROR` (`مبالغ سفارشی باید آرایه‌ای از اعداد صحیح باشد.`).
- **QA-07:** `POST /auth/link` JSON `{"token":123}`, `{"token":true}`, `{"token":null}` → each `400`, `Content-Type: text/plain; charset=UTF-8`, body `لینک ورود نامعتبر است.` (no 500).
- **Regression test additions:** `tests/worker-integration.test.ts` tests `12. QA-01/02…` through `17. QA-07…` (each with explicit `30_000` ms timeout; 17 integration tests total); `tests/messages.test.ts` adds `normalizes bare CR and CRLF line endings to \n escapes` (15 tests in file; 52 unit tests total).

### 8.4 Remaining issues & residual notes

- **Open findings from QA-01..QA-07: none.** All are FIXED/VERIFIED; final verdict PASS.
- **Accepted legacy behaviors (documented, non-blocking):** `remind_days` entries are still filtered/coerced via legacy numeric parsing (contract §5.7 documents filtering; booleans/numeric strings in the array are coerced by `Number()` before the 0–30 integer filter — only non-array values return 400); unknown/invalid `provider` is ignored as before (contract §5.3/§5.4); non-`/api` routes (`/auth/link`, `/auth/dev-login`, `/auth/logout`) retain their text/HTML behavior and are not covered by the JSON envelope/`no-store` rule. No action requested; all are outside QA-01..07 acceptance criteria.
- **Security/hygiene re-check:** `git status --short` shows only the existing untracked project files (no `backup-local.sql`, `.env*`, `.dev.vars*`, `dist`, `node_modules`, `.wrangler`); `backup-local.sql` contents were never read; no secrets added; QA-only `.wrangler/qa-recheck-migrations`, `.wrangler/qa-recheck-probes`, `.wrangler/qa-integration-*` persist dirs and temporary probe script were removed; `Get-CimInstance Win32_Process` showed no leftover `node.exe`/wrangler dev workers after cleanup; `.wrangler/` contains only pre-existing `cache`, `state`, `tmp`.
- **Unverified scope unchanged from §6:** no production/remote deploy, remote D1/secret check, live Telegram API test, browser UI E2E, Android app, or cron trigger test was performed.
