# Mobile API Readiness Review — Ghestam v2 (Phase 1)

- **Reviewer:** `ghestam-mobile` (Android Mobile App Engineer, Flutter / Kotlin)
- **Date:** 2026-12-21
- **Scope:** Android (Kotlin / Jetpack Compose and Flutter) readiness of `docs/API_CONTRACT.md` (v2 Phase 1) and the Bearer authentication design.
- **Sources reviewed:** `docs/API_CONTRACT.md` (authoritative, approved 2026-12-21), `docs/PHASE_PLAN.md`, `src/worker/auth.ts`, `src/worker/pin.ts`, `src/worker/errors.ts`.
- **Not reviewed as implementation:** backend routes are still being completed in parallel, so this review judges the contract; code was read only for reference. No remote commands were run. No runtime/build verification was applicable in Phase 1.
- **Boundary:** read-only review. This file is the only file created or modified.

## 1. Verdict

**APPROVED WITH ADJUSTMENTS**

| Classification | Count | Meaning |
|---|---|---|
| BLOCKER | 0 | Nothing prevents a native Android client from implementing the Phase 1 contract. |
| RECOMMENDED-NOW | 5 | Low-cost contract wording additions/clarifications that should land in Phase 1 before backend and web freeze behavior. None requires a schema change or a new auth mechanism. |
| DEFER | 7 | Explicitly accepted Phase 2–5 gaps; mobile will not depend on them in Phase 1. |

The contract is mobile-ready for the core read/write flows: Bearer token issuance/rotation/revocation, a stable `{ error, code }` envelope, integer Toman money, date-only due dates, UTC timestamps, and a PIN that is clearly a UI lock rather than an API credential. The recommended adjustments are documentation-level (plus one optional additive PATCH field and one small backend 404 handler); they do not change any existing response shape or status code.

## 2. Auth flow review

### 2.1 What works for Android

- `POST /api/auth/token` accepts `{ login_token }`, `{ auth_token }`, or an empty body with a valid `Authorization: Bearer` (or cookie). The first two are usable from a native app without cookies or a WebView. The empty-body rotation gives Android a refresh primitive without a new endpoint.
- Success response `{ token, token_type: "Bearer", expires_at, user }` is self-contained: the client can persist token, expiry, and the user profile atomically, then call `GET /api/me` on later launches.
- Session TTL is 365 days, stored in `sessions.expires_at`; `expires_at` is returned so the client can proactively rotate before expiry instead of waiting for a 401.
- `POST /api/auth/revoke` with the current Bearer token returns `200 { ok: true }` and deletes the session row. An already-revoked/unknown token returns `401 UNAUTHORIZED`. This is a clean logout for a single-device app.
- `extractBearerToken` in `auth.ts` accepts the scheme case-insensitively and trims whitespace, so standard HTTP clients (OkHttp, Ktor, Dio) work without special casing.

### 2.2 Android auth rules derived from the contract

1. **Credential acquisition:** call `POST /api/auth/token` with `{ auth_token }` (one-time, Telegram-issued) or `{ login_token }` (permanent, 48 hex). See M-R2 — the contract does not yet describe how a standalone Android app obtains its first credential.
2. **Storage:** store the session token, `expires_at`, and `login_token` (if the user chooses to keep it for re-login) only in Android Keystore-backed storage:
   - Kotlin: `EncryptedSharedPreferences` (MasterKey `AES256_GCM`) or a DataStore encrypted with a Keystore AES-GCM key.
   - Flutter: `flutter_secure_storage` (Android Keystore).
   - Never in `SharedPreferences` plaintext, `localStorage`, WebView storage, logcat, analytics, crash reports, or app backups (`android:allowBackup="false"` / `dataExtractionRules` excluding the auth store).
3. **Header:** send `Authorization: Bearer <token>` on every `/api/*` request except `GET /api/health` and `POST /api/auth/token`. Do **not** send `X-Telegram-Init-Data` from the native app. The parity rule in §2 means a stale or malformed `X-Telegram-Init-Data` header would hard-fail with `401 INVALID_TELEGRAM_AUTH` and would not fall through to Bearer; a native client must never attach that header.
4. **Rotation:** empty-body `POST /api/auth/token` authenticated with the current Bearer token returns a new token; the old token remains valid until revoked or expired. The client must atomically replace the stored token (write new token, discard old) and treat a rotation failure as non-fatal — the existing token stays valid. Client-side refresh policy: rotate on launch if `expires_at` is within 30 days, or simply keep using the token until a 401. Rotation is not a revocation; optional cleanup: call `/api/auth/revoke` on the old token if a server-side revocation-all is added later (not in Phase 1).
5. **401 handling:**
   - `401 UNAUTHORIZED` on any authenticated call → clear stored session token and route to the login screen (M-R2). Do not retry in a loop.
   - `401 INVALID_TELEGRAM_AUTH` → not produced by native clients (no `X-Telegram-Init-Data`); map to a generic re-login if it ever appears (e.g., future Telegram-based native sign-in).
   - `401 INVALID_CREDENTIALS` → returned only by `POST /api/auth/token`: the supplied `login_token`/`auth_token` is unknown, used, or expired. Keep the user on the login screen and ask for a fresh link; never retry the same credential.
6. **Logout:** call `POST /api/auth/revoke` with the Bearer token; even if the call fails (offline/401), wipe the local token and user cache immediately. Treat 401 from revoke as success.
7. **401 vs 403 separation:** 401 always means the API session is missing/invalid → re-authentication. 403 means the session is valid but the action is refused → never log the user out on 403. PIN codes are 403 only (see §5).

### 2.3 Token hygiene

- `GET /api/me`, the token response, and backup export may contain `login_token` and `ics_token`. These are secret-equivalent. The Android app must mask them in UI, copy them only on explicit user action, and exclude them from logs, crash reports, clipboard previews where possible, and auto-backup. See M-R5.
- `login_token` is permanent until regenerated. Storing it on-device is optional; the minimum viable secret on-device is the session token. If stored, it belongs in the same Keystore-backed store.

## 3. Error envelope and client mapping

Every **matched** `/api/*` failure returns `{ "error": "<Persian message>", "code": "<STABLE_CODE>" }`. `error` is safe to show as a fallback; `code` drives client behavior. Non-`/api` routes (`/telegram/webhook`, `/auth/*`, `/u/*`, `/ics/:token`) do **not** use the envelope and are not consumed by the Android app. See M-R1 for unmatched `/api/*` paths/methods.

| HTTP | `code` | When | Recommended Android mapping |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | Malformed JSON or invalid/missing field | Keep the form open, show `error` inline or in a snackbar; highlight the offending field from local validation first. Do not clear form state. |
| 400 | `INVALID_TOKEN` | `login_token` fails `/^[a-f0-9]{32,}$/i` in `POST /api/auth/token` | Login screen: "invalid link/token format" using `error`; do not retry. |
| 401 | `UNAUTHORIZED` | Missing/expired/revoked Bearer or cookie on any protected route (also revoke with dead token) | Clear session, navigate to login, show a one-time "session expired" message. Never auto-retry. |
| 401 | `INVALID_TELEGRAM_AUTH` | `X-Telegram-Init-Data` invalid/expired (Mini App only) | Not expected on native; map to generic re-login. Never send this header natively. |
| 401 | `INVALID_CREDENTIALS` | `login_token`/`auth_token` unknown, used, or expired in `POST /api/auth/token` | Login screen: show `error`, prompt for a new link; discard the failed credential. |
| 403 | `FORBIDDEN` | Webhook secret mismatch | Should never appear on mobile; show generic "access denied" without logout. |
| 403 | `PIN_REQUIRED` | A PIN-gated action needs `current_pin` because a PIN is already set | Show a "current PIN" prompt (change/remove PIN flow); keep the user on the lock/settings screen. |
| 403 | `PIN_INVALID` | Supplied `current_pin` (or `pin` on DELETE) is wrong | Inline "wrong PIN" message; clear the input; keep the API session. See §5 for throttling UX. |
| 404 | `NOT_FOUND` | Resource missing or not owned | Remove the stale local item and refresh `GET /api/plans`. |
| 409 | `CONFLICT` | Reserved for Phase 2+ | Generic conflict message with `error`; refresh state. |
| 429 | `TOO_MANY_ATTEMPTS` | Reserved for Phase 2 PIN/rate-limit hardening | Show `error`; back off with a timer; no automatic retry storm. |
| 500 | `INTERNAL_ERROR` | Unexpected server error | Generic "server error, try again" message; optional offline retry. Never show stack traces (server never sends them). |
| — | `NETWORK` / `UNKNOWN` (client-synthesized) | IOException/DNS/timeout, or a non-JSON/HTML body (e.g., Cloudflare 5xx page, SPA fallback) | Same generic error with retry; log only status + code, never the body for auth calls. |

Implementation note (Kotlin): parse errors as `JsonObject` and read `code`/`error` defensively — the JSON body may be empty or HTML on infrastructure failures, so the parser must not throw on non-JSON error bodies. In Flutter, guard `jsonDecode` the same way.

## 4. Data shapes, timestamps, and money

### 4.1 Parsing rules

- **Timestamps** (`paid_at`, `snoozed_until`, `created_at`, `expires_at`, `exported_at`): ISO-8601 UTC with `Z` and millisecond precision (e.g., `2026-12-21T08:30:00.000Z`). Kotlin: parse with `java.time.Instant.parse` (minSdk 26) or `kotlinx-datetime`; Flutter: `DateTime.parse(...).toUtc()`. Store as UTC epoch millis. Render in `Asia/Tehran` for display, regardless of device timezone.
- **Due dates** (`due_date`, `first_due_date`): Gregorian date-only `YYYY-MM-DD`, **not** a timestamp. Parse as `LocalDate` / calendar date with no timezone conversion; converting via UTC midnight can shift the day on devices west of UTC. Convert to Jalali at the display layer only (native Jalali library/algorithm on Android; the API never sends Jalali).
- **`snoozed_until`:** an ISO UTC timestamp in the payload, but reminder logic compares it against the Tehran local date (`YYYY-MM-DD`) per §3.3. Android must display/edit it in Tehran time to avoid off-by-one-day surprises.
- **Money:** integer Toman, no decimals. Use 64-bit integers (`Long` in Kotlin, `int`/`num` in Dart) — never `Int` (32-bit overflow above ~2.1 billion Toman is unlikely but free to avoid) and never floating point. Contract says "safe integer" for `default_amount` (JS `Number.MAX_SAFE_INTEGER`), so treat server-validated amounts as `Long` and reject non-integer values locally. Display with Persian digits and thousands separators (`NumberFormat` locale `fa-IR` or custom); send inputs as ASCII integers.
- **IDs:** positive integers (`Long`). `:id` path params must be validated as positive integers before sending; contract returns `400 VALIDATION_ERROR` for invalid `:id` on plans and `404 NOT_FOUND` for not-owned/missing.

### 4.2 Model notes for the Android data layer

- **User** (`GET /api/me` → `{ user, devAuthBypass }`; token response → `user` inside `{ token, token_type, expires_at, user }`): nullable `monthly_income`, `remind_days` descending unique ints, `theme`/`color_mode` enums, booleans `weekly_summary`, `overdue_reminder`, `pin_enabled`; secrets `login_token`, `ics_token`; `pin_hash` is never present. `devAuthBypass` is always `false` in production and can be ignored by the UI.
- **Plan:** `plan_type` is an enum (`installment | check | single`); preserve unknown values defensively (treat as `installment` for rendering) because new enum values are additive-compatible only if the client tolerates them. Optional strings (`sayadi_id`, `recipient_name`, `payment_info`, `note`) default to `""`, never `null`. `archived` is boolean. `first_due_date` is the earliest installment due date.
- **Create rules are type-dependent** (§5.3): for `check`/`single`, `installment_count` must be omitted or `1`, `paid_count` omitted or `0`, `interval_months` omitted or `1`, and `remaining_amounts` is rejected. The Android form must branch on `plan_type` and omit (not send as `null`) fields that do not apply. `next_due_date` wins over `first_due_date` if both are sent — the client should send only one (`next_due_date` for create, matching the server preference).
- **Read-after-write pattern:** `POST /api/plans`, `PATCH /api/plans/:id`, `DELETE /api/plans/:id`, `PATCH /api/installments/:id`, and `POST /api/backup/import` all return the full `plans[]` and `installments[]` lists. The Android repository should replace its local mirror from the response inside one database transaction rather than mutating rows piecemeal.
- **Installment:** `paid_at` null means unpaid; `paid: true` sets `paid_at = COALESCE(paid_at, now)` (already-paid re-mark is idempotent) and clears `snoozed_until`; `paid: false` clears `paid_at` only. `receipt_note` is writable (≤500 trimmed, `""` clears). `receipt_file_id` is a Telegram `file_id` string (≤256) or `null` — writable as a raw string but not uploadable by Android in Phase 1 (see D-3); the Android UI should only expose `receipt_note` editing and hide any "attach photo" action. The `planCompleted` / `completedPlanTitle` fields on PATCH installment can be used for a completion celebration.
- **Providers:** `bank_loan | store | digipay | snapppay | car | other`. Unknown providers on create collapse to `other`; on PATCH an invalid provider is silently ignored (asymmetric — client should send only known enum values).
- **PlanShare:** DB table only; no REST endpoints or nested objects in Phase 1. Android should not model it yet (D-2).
- **Backup export/import:** `GET /api/backup/export` returns `version: 2`, `exported_at`, `settings`, `plans[]` with nested `installments[]` (`due_date`, `amount`, `paid_at`, `receipt_note`, `receipt_file_id`). Import accepts version 1 or 2, is additive (never deletes), `plans` count 1–200, and responds with `{ importedCount, plans, installments }`. Android import must require explicit confirmation, save the exported JSON via SAF (`ACTION_CREATE_DOCUMENT`), and read via `ACTION_OPEN_DOCUMENT`; no automatic background import.

## 5. PIN review

- The PIN is a **UI lock** (lock screen / quick-blur gate) and never replaces API authentication. Every API call still requires the Bearer token; the server does not consult the PIN on `/api/plans`, `/api/me`, etc. Therefore the Android app must not treat "PIN verified" as authenticated state and must not store data unencrypted on the assumption the PIN protects it. If the local offline database (Phase 5) holds financial data, rely on Android's file-based encryption (and optionally a SQLCipher key in Keystore), not on the Ghestam PIN.
- `POST /api/auth/verify-pin` (auth required) with `{ pin }` returns `200 { valid: boolean }`; no PIN set → `200 { valid: true }`; malformed `pin` → `200 { valid: false }`. Only `401 UNAUTHORIZED` indicates the API session is dead. A 403 should not occur from verify-pin itself.
- PIN format: 4–8 digits; Persian/Arabic digits normalized to ASCII (`toEnglishDigits` then `trim`, `^\d{4,8}$`). The Android lock screen should accept both Persian (۰-۹) and ASCII digit input (Persian keyboard/numeric keypad) and normalize client-side before sending; the server normalizes again. Note the server normalization also accepts a JSON number and trims whitespace (`pin.ts`), but the client should always send a normalized ASCII string.
- Set/change: `POST /api/settings/pin` with `{ pin, current_pin? }`. If a PIN already exists (`user.pin_enabled == true` from `/api/me`), `current_pin` is required: missing → `403 PIN_REQUIRED`, wrong → `403 PIN_INVALID`. On first set, `current_pin` is ignored. Remove: `DELETE /api/settings/pin` with JSON body `{ current_pin }` when a PIN is set; idempotent `200 { ok: true, pin_enabled: false }` when no PIN is set. Note that `DELETE` carries a JSON body: OkHttp needs `delete(jsonBody, contentType)` / Retrofit `@HTTP(method = "DELETE", hasBody = true)`, Ktor `delete { contentType(ContentType.Application.Json); setBody(...) }`, Dio `dio.delete(url, data: ...)`. The client must not put the PIN in the URL.
- No lockout in Phase 1: `verify-pin` can be called repeatedly; `429 TOO_MANY_ATTEMPTS` is reserved for Phase 2 hardening (D-4). The Android lock screen should still apply client-side UX backoff (e.g., 500 ms disabled state after wrong attempt) to avoid accidental rapid taps, but must not present this as security, and must still handle a future `429` with `TOO_MANY_ATTEMPTS` gracefully.
- After 5 wrong attempts, the app may optionally offer "logout / re-login via Telegram" as a recovery path — that requires the API session to be revoked and cannot be unlocked by the PIN alone. Do not lock the user out of the account permanently based on a client-side counter.
- Lock triggers: on cold start when `user.pin_enabled`, on return from background (app-switcher preview should use `FLAG_SECURE` or a blurred snapshot), and before revealing Quick-Blur-masked amounts. `pin_enabled` can change server-side; refresh from `/api/me` on resume.

## 6. Findings

### 6.1 BLOCKER

None.

### 6.2 RECOMMENDED-NOW

#### M-R1 — Unmatched `/api/*` routes/methods bypass the JSON error envelope
- **Where:** contract §1.1 ("Every failed `/api/*` request returns a JSON object…") vs §6 routing rule 1 (catch-all `ASSETS.fetch`, `404 text if no ASSETS`).
- **Rationale:** A wrong method (e.g., `PUT /api/plans/12`) or a typo'd path under `/api/*` matches no Hono route and falls through to the ASSETS catch-all, returning SPA HTML or plain-text 404 — not `{ error, code }`. Android's error mapper must then synthesize an error. The fix is a 3-line `/api/*` fallback after `authMiddleware` (return `apiError(c, 404, 'NOT_FOUND', 'مسیر مورد نظر یافت نشد.')`) plus, if desired, a 405 handler. Either way the contract should state the guarantee accurately.
- **Proposed contract wording (add to §1.1, after the code table):**
  > Every matched `/api/*` route returns the `{ error, code }` envelope on failure. Any unmatched method or path under `/api/*` also returns JSON: `404 { "error": "مسیر مورد نظر یافت نشد.", "code": "NOT_FOUND" }` (after `authMiddleware`, so unauthenticated requests still return `401 UNAUTHORIZED` first). Clients must nevertheless tolerate non-JSON error bodies from infrastructure (Cloudflare, proxies) and map them to a generic network/server error.
- **Owner action:** approve wording; `ghestam-backend` adds the `/api/*` fallback before the ASSETS catch-all. No schema impact, no existing behavior change for matched routes.

#### M-R2 — Native Android credential acquisition and session lifecycle are undefined
- **Where:** contract §2/§2.1/§2.3; §2.3 only describes cookie-based web flows (`/u/:token`, `/auth/link`).
- **Rationale:** A standalone Android app has no cookie jar and no Telegram WebApp `initData`. The contract says how to exchange credentials but not how the user obtains the first `auth_token` or `login_token`. Without a defined onboarding path, Phase 5 will have to improvise (e.g., a WebView that defeats the purpose of Bearer auth). The lightest contract-level answer is a deep link from the Telegram bot plus in-app paste of the login link/token; exact bot command names can be Phase 5 detail.
- **Proposed contract wording (new §2.4):**
  > **Native client onboarding.** A native client (Android) obtains its first credential from the Telegram bot: either a one-time `auth_token` delivered via a bot link/deep link (`https://t.me/<bot>?start=<payload>`) and exchanged with `POST /api/auth/token { "auth_token": "…" }`, or the permanent `login_token` entered/pasted by the user and exchanged with `{ "login_token": "…" }`. A one-time `auth_token` is consumed on first successful exchange. The client stores `token` and `expires_at` in OS secure storage and sends `Authorization: Bearer <token>`. It refreshes by calling `POST /api/auth/token` with an empty body and the current Bearer token, atomically replacing the stored token; the previous token remains valid until revoked or expired. `POST /api/auth/revoke` logs the device out. Native clients never send `X-Telegram-Init-Data`.
- **Owner action:** approve the wording and confirm which first-login path (bot deep link with one-time `auth_token`, or `/u/:token` link paste) is the Phase 5 default. Mobile recommendation: bot deep link → one-time `auth_token` → Bearer; keep `login_token` paste as a fallback.

#### M-R3 — `snoozed_until` is readable but not writable through the API
- **Where:** contract §3.3 (`Installment.snoozed_until`) and §5.6 (`PATCH /api/installments/:id` field list).
- **Rationale:** `snoozed_until` appears in the Installment shape and `paid: true` clears it, but no endpoint accepts it, so the Android app cannot implement "snooze this installment" or the server would reject/ignore the field. Either the contract should expose it (additive optional field) or state explicitly that snooze is Telegram-bot-only. Mobile recommends exposing it so the native app reaches parity with the bot.
- **Proposed contract wording (§5.6 table, new row):**
  > | `snoozed_until` | ISO-8601 UTC timestamp string, or `null` to clear. When set, must be in the future relative to server `now` (else `400 VALIDATION_ERROR`). `paid: true` in the same request clears it, as today. |
- **Owner action:** approve the additive optional field; `ghestam-backend` implements it in `PATCH /api/installments/:id`. If not approved, mobile will hide snooze controls and this moves to DEFER as an explicit parity gap.

#### M-R4 — Contradictory HTTP-status/code notation for `PIN_REQUIRED`
- **Where:** contract §1.1 (403 `FORBIDDEN` = webhook secret mismatch) vs §5.8 "missing: `403 FORBIDDEN` (`code: "PIN_REQUIRED"`), wrong: `403 PIN_INVALID`".
- **Rationale:** The §5.8 phrasing can be read as sending HTTP status 403 with code `FORBIDDEN` or code `PIN_REQUIRED`; the contract table and `errors.ts` make `PIN_REQUIRED` the code. Since clients branch on `code`, the wording should be unambiguous.
- **Proposed contract wording (§5.8, replace the sentence):**
  > If the user already has a PIN, `current_pin` is required and must verify: missing → HTTP 403 with `code: "PIN_REQUIRED"`; wrong → HTTP 403 with `code: "PIN_INVALID"`. If no PIN is set, `current_pin` is ignored.
- **Owner action:** editorial correction in `docs/API_CONTRACT.md`.

#### M-R5 — Sensitive-field handling rule for clients is missing
- **Where:** contract §3.1 (`login_token`, `ics_token` in `User`) and §2.1 (token response).
- **Rationale:** `GET /api/me` and the token response return `login_token` and `ics_token` on every call. On mobile, this data flows through logs, crash reporters, and screenshot/overview caches. A one-line contract rule makes the obligation explicit for both web and mobile.
- **Proposed contract wording (add to §2 security note):**
  > Clients MUST treat `token`, `login_token`, `ics_token`, and PINs as secrets: store session tokens only in OS secure storage (Android Keystore / EncryptedSharedPreferences / flutter_secure_storage; never `localStorage` or plain SharedPreferences), exclude them from logs, analytics, crash reports, and OS auto-backup, and mask `login_token`/`ics_token` when displayed.
- **Owner action:** approve wording; no backend change.

### 6.3 DEFER

| ID | Item | Rationale / mobile position |
|---|---|---|
| D-1 | Offline sync metadata: `updated_at` on Plan/Installment, client-generated IDs/idempotency keys, tombstones, conflict resolution, delta/`since` sync | Accepted in D5. Without it, Android offline mode in Phase 5 is limited to a read-only cache of the last `GET /api/plans`; all mutations require connectivity and "last write wins" full-list replacement. Android architecture will use Room/SQLite mirror + explicit "synced offline / requires connection" states so additive sync metadata can be adopted later without UI rewrite. |
| D-2 | `plan_shares` REST endpoints | Phase 4. Table exists only; Android does not model sharing in Phase 1. |
| D-3 | Receipt image upload | `receipt_file_id` is an opaque Telegram `file_id`; Android cannot create one and Phase 1 has no upload endpoint. Android edits `receipt_note` only; attach-photo UI hidden until a real upload endpoint (multipart or presigned) exists. |
| D-4 | PIN attempt lockout (`429 TOO_MANY_ATTEMPTS`) and rate limiting on public `POST /api/auth/token` | Phase 2 hardening. Android handles `429` generically with backoff; no client dependence. Brute-forcing the 48-hex `login_token` or 64-hex session token is not practical, but the public token endpoint should still be rate-limited server-side later. |
| D-5 | CORS | Not enabled by design; native OkHttp/Ktor/Dio clients do not enforce CORS. Only revisit if Android switches to a WebView/TWA or browser-based login page that calls the API from a web origin. |
| D-6 | Push notifications (FCM) and server-driven reminder delivery | Not in the contract. Phase 5 local reminders are scheduled on-device (WorkManager) from `due_date` at the user's `remind_hour` in `Asia/Tehran`; no server push token registration needed. Revisit only if cross-device reminder parity becomes a requirement. |
| D-7 | API version/capability advertisement (`/api/health` returns only `{ ok, devAuthBypass }`) | Not needed in Phase 1. Recommend future additive `apiVersion`/`features` fields when v3 or sync metadata lands; Android tolerates missing fields today. |

## 7. Phase 5 implementation notes (non-blocking, for planning)

- **Networking:** OkHttp + kotlinx.serialization (or Retrofit) / Ktor client; single interceptor injecting `Authorization: Bearer` and mapping the error envelope to a sealed `ApiError(code, httpStatus, persianMessage)`. Timeouts around 15–20 s; retry only idempotent GETs with exponential backoff; never auto-retry `POST /api/plans` without an idempotency key (none exists yet — D-1).
- **Local cache:** Room (Kotlin) / sqflite or Drift (Flutter) storing `Plan` and `Installment` mirrors plus `User`; refresh from `GET /api/plans` and replace transactionally. Mark cache read-only when offline.
- **Notifications:** exact alarm permission (`SCHEDULE_EXACT_ALARM` or WorkManager inexact is acceptable) for due-date reminders and `snoozed_until` suppression; convert `due_date` to Tehran local time, not device timezone.
- **Security:** `FLAG_SECURE` on lock/amount screens where appropriate; disable auto-backup for auth stores; certificate pinning is optional (Workers managed cert chain can rotate — prefer standard TLS validation unless the owner requests pinning).
- **Framework decision** remains a Phase 5 sign-off item; nothing in this contract favors Kotlin over Flutter or vice versa. Kotlin/Compose gives direct access to Keystore, `EncryptedSharedPreferences`, and WorkManager; Flutter gives a single shared Dart codebase if the web logic is ported. Recommendation will be presented separately at Phase 5 start.

## 8. Summary for `ghestam-owner`

- **Verdict:** APPROVED WITH ADJUSTMENTS.
- **Findings:** 0 BLOCKER, 5 RECOMMENDED-NOW (M-R1…M-R5), 7 DEFER (D-1…D-7).
- **Recommended adjustments (all add optional fields/wording; no existing response shape or status code changes):**
  1. M-R1: JSON `404 NOT_FOUND` fallback for unmatched `/api/*` routes/methods so the error envelope is truly universal.
  2. M-R2: Add §2.4 defining native client onboarding (Telegram bot deep link / one-time `auth_token` or `login_token` paste → Bearer, empty-body rotation, revoke) and confirm the Phase 5 default path.
  3. M-R3: Add optional `snoozed_until` (ISO UTC timestamp or `null`) to `PATCH /api/installments/:id`, or document snooze as bot-only.
  4. M-R4: Fix §5.8 wording to "HTTP 403 with `code: "PIN_REQUIRED"`".
  5. M-R5: Add the sensitive-field handling rule (`token`, `login_token`, `ics_token`, PIN) for clients.
- **Unverified:** backend implementation of these routes was incomplete during review; nothing was executed, built, or tested (Phase 1 desktop review only). Only `docs/reviews/mobile-api-review.md` was written.

## 9. Phase 4 Android-readiness addendum (2026-12-24)

Status: **READY for Phase 5 implementation against `docs/API_CONTRACT.md`** (0 blockers). This addendum records what is now available for the native Android client after Phases 2–4 and the local Phase 4 freeze.

### 9.1 Phase 2–4 endpoints verified in the contract

| Area | Contract location | Android notes |
|---|---|---|
| `GET /api/analytics` | §5.10 | Authenticated (Bearer accepted), `Cache-Control: no-store`, owner-scoped non-archived plans only. Response fields (`generated_at` ISO UTC, `today_iso`, `monthly_income`, `red_month_threshold`, `months[]`, `freedom` incl. `relief_milestones`/`next_relief`) are fully described; `income_ratio` may be `null`; parse with defensive nullable models. |
| `GET /api/plans/:id` | §5.2.1 | Returns `{ plan, plans, installments }` for owner/editor/viewer; unknown/revoked/unrelated → `404 NOT_FOUND`. |
| `POST /api/plans/:id/shares` (owner) | §5.6.1 | Body `{ member_label?, share_ratio?, role? }`; `201` contains top-level share fields and nested `share` with `share_token`/`share_url` plus ISO UTC `created_at`. |
| `GET /api/plans/:id/shares` | §5.6.1 | Owners receive `share_token`/`share_url`; editors receive stripped rows; viewers → `403 FORBIDDEN`; ordered `created_at ASC, id ASC`. |
| `DELETE /api/plans/:id/shares/:shareId` (owner) | §5.6.1 | `200 { ok: true }`; missing/wrong-plan share → `404 NOT_FOUND`; immediate access revocation. |
| `POST /api/shares/:token/accept` | §5.6.1 | Any authenticated caller; unknown token → `404`; owner self-accept or already-claimed/other-access conflict → `409 CONFLICT`; same-caller replay → idempotent `200` with `already_member: true`. |
| Receipt fields | §3.3, §5.6, §5.6.2 | `receipt_note` (≤500, trimmed) and `receipt_file_id` (Telegram `file_id` ≤256 or `null`) are documented; Android edits `receipt_note` only and uses `has_receipt`/`receipt_file_id !== null` for display. Binary upload/R2 is still deferred (D-3). |

### 9.2 Cross-cutting mobile requirements confirmed

- **Auth:** Bearer tokens remain first-class for all `/api/*` routes (except `GET /api/health` and `POST /api/auth/token`); 401 handling, rotation and revocation in §2/§2.1/§2.2 match the Android flow above. Native clients never send `X-Telegram-Init-Data`.
- **Timestamps/dates/money:** ISO-8601 UTC strings for timestamps (`created_at`, `paid_at`, `generated_at`, `expires_at`, etc.), date-only `YYYY-MM-DD` for due dates, integer Toman for all amounts (contract §1 and §4.1).
- **Error envelope:** every matched or unmatched `/api/*` failure returns `{ error, code }` (M-R1 fallback implemented; §1.1); 403 `PIN_REQUIRED`/`PIN_INVALID` wording verified (M-R4).
- **Sensitive fields:** client secret-handling rule added to §2 (M-R5): treat `token`, `login_token`, `ics_token`, PINs as secrets and keep them out of logs/crash reports/auto-backup.
- **PWA scope note:** the Phase 4 Service Worker is web-only and caches static app-shell assets only; it does not alter any API response, endpoint, or mobile contract behavior.

### 9.3 Remaining items for Phase 5 planning (non-blocking)

- **Framework decision** (Kotlin/Compose vs. Flutter) remains a Phase 5 kickoff item; no Phase 2–4 endpoint favors either.
- **M-R2** native onboarding wording is still a Phase 5/owner approval item (bot deep link with one-time `auth_token` recommended, `login_token` paste fallback).
- **M-R3** (`snoozed_until` writable via API) remains deferred/bot-only; Android should hide snooze controls unless the owner later approves the additive field.
- **D-1..D-7** remain deferred as listed in §6.3 (offline sync metadata, receipt upload, PIN lockout/rate limiting, CORS, FCM/push, capability versioning).
