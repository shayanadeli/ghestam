# Ghestam API Contract — v2 (Phase 1)

> **Status:** Phase 1 approved 2026-12-21; Phase 2–4 endpoints, auth, receipts, analytics, shares and mobile readiness verified and frozen locally 2026-12-24 for Android Phase 5.
> **Owner:** `ghestam-owner` (Lead Architect & Product Owner). Only the owner approves changes.
> **Consumers:** Worker backend (`src/worker`), Web / Telegram Mini App / PWA (`src/web`), Android mobile app (Phase 5).
> **Scope note:** This contract is the source of truth for the REST API. Persian UI copy and message wording are
> implementation details unless explicitly listed here.

---

## 1. Conventions

| Topic | Rule |
|---|---|
| Base URL (prod) | `https://ghestam.wandering-queen-6be1.workers.dev` |
| Base URL (local) | `http://127.0.0.1:8787` (`wrangler dev`) |
| Format | JSON UTF-8 for all `/api/*` endpoints; `Content-Type: application/json` |
| Caching | All authenticated `/api/*` responses: `Cache-Control: no-store` |
| Auth scope | Every `/api/*` route requires authentication **except** `GET /api/health`, `POST /api/auth/token`, and (in local dev only) `POST /auth/dev-login`. |
| Money | Integer **Toman** (no decimals). IDs are positive integers. |
| Dates | Gregorian ISO dates `YYYY-MM-DD` for due dates (`due_date`, `first_due_date`). Clients convert to Jalali for display. |
| Timestamps | ISO-8601 UTC with `Z` (e.g. `2026-12-21T08:30:00.000Z`) for `paid_at`, `snoozed_until`, `created_at`, `expires_at`, `exported_at`. |
| Persian digits | Accepted where numeric strings are validated (PIN); normalized to ASCII internally. |
| Backward compatibility | Within v2 only **additive** changes: new optional request fields, new response fields, new endpoints. Never rename or remove a field or change a status code. Breaking changes require `/api/v3`. |
| CORS | Not enabled in Phase 1 (same-origin PWA + native mobile clients only). |

### 1.1 Error envelope

Every failed `/api/*` request returns a JSON object with **at least** these two fields:

```json
{ "error": "پیام خطای فارسی برای نمایش به کاربر", "code": "VALIDATION_ERROR" }
```

- `error` — human-readable Persian message (existing messages preserved).
- `code` — stable English machine code for clients (mobile maps codes to localized strings).

| HTTP | `code` | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Malformed JSON or invalid/missing field |
| 400 | `INVALID_TOKEN` | Login/auth link token is malformed |
| 401 | `UNAUTHORIZED` | No valid session (missing/expired/revoked Bearer token or cookie) |
| 401 | `INVALID_TELEGRAM_AUTH` | `X-Telegram-Init-Data` is invalid or expired |
| 401 | `INVALID_CREDENTIALS` | Login token / auth token in `POST /api/auth/token` is unknown, used, or expired |
| 403 | `FORBIDDEN` | Webhook secret mismatch, or authenticated caller's plan role lacks permission (e.g. `viewer` trying to mutate, member trying to manage shares) |
| 403 | `PIN_REQUIRED` | A `current_pin` is required because a PIN is already set |
| 403 | `PIN_INVALID` | Supplied `current_pin` (or `pin` on DELETE) is wrong |
| 404 | `NOT_FOUND` | Resource does not exist, is unrelated to the caller (stranger), or the actor has no relationship to the plan/installment/share |
| 409 | `CONFLICT` | State conflict (e.g. invite already claimed by another user, owner self-joining own share, duplicate membership on the same plan) |
| 429 | `TOO_MANY_ATTEMPTS` | Reserved for Phase 2 PIN/rate-limit hardening |
| 500 | `INTERNAL_ERROR` | Unexpected server error (never leaks stack traces) |

Non-`/api` routes keep their existing behavior (`/telegram/webhook` → 403 `{error:"Forbidden"}`; `/auth/*` → HTML or text; `/ics/:token` → text/plain ICS).

Unmatched `/api/*` paths and unsupported methods on `/api/*` return `404 { "error": "...", "code": "NOT_FOUND" }` as JSON
(never the SPA shell), after auth middleware. Authenticated `/api/*` failures and `/api/auth/token` responses include
`Cache-Control: no-store`.

---

## 2. Authentication

Four mechanisms are evaluated by `authMiddleware` in this exact order:

1. **Telegram Mini App `initData`** — header `X-Telegram-Init-Data: <raw initData>`.
   Verified with HMAC-SHA256 per Telegram WebApp spec; `auth_date` must be within 24 h (300 s clock skew allowed).
   On success the user is upserted (`telegram_id`, `chat_id = telegram id`, display name) and authenticated.
   **Parity rule:** if this header is present and non-empty while `BOT_TOKEN` is configured, an invalid value returns
   `401 INVALID_TELEGRAM_AUTH` immediately; it does **not** fall through to other methods.
2. **Bearer token** — header `Authorization: Bearer <session_token>`.
   `<session_token>` is a session id created by `POST /api/auth/token` (or `POST /auth/dev-login`), stored in the
   `sessions` table with `expires_at` (default TTL: 365 days). Valid iff the session exists and `expires_at > now`.
3. **Session cookie** — `ghestam_session=<session_id>; Path=/; HttpOnly; SameSite=Lax` (plus `Secure` on https).
   Issued by `GET /u/:token`, `POST /auth/link`, `POST /auth/dev-login`. Same `sessions` table as Bearer.
4. **Dev bypass** — only when `DEV_AUTH_BYPASS === "true"` (local dev only, never production): optional header
   `X-Dev-User-Id` (defaults to user `1`).

On failure: `401 { "error": "لطفاً از طریق ربات تلگرام یا لینک ورود وارد شوید.", "code": "UNAUTHORIZED" }`.

> **Security note:** The privacy PIN is a **UI lock** (quick-blur / lock screen) and never replaces API
> authentication. Every API call still requires one of the auth mechanisms above. Clients MUST treat `token`,
> `login_token`, `ics_token`, and PINs as secrets: store session tokens only in OS secure storage (Android Keystore /
> EncryptedSharedPreferences / `flutter_secure_storage`; never `localStorage` or plain `SharedPreferences`), exclude them
> from logs, analytics, crash reports, OS auto-backup, and mask `login_token`/`ics_token` when displayed; copy only on
> explicit user action. Native clients MUST NOT send `X-Telegram-Init-Data` (a stale/invalid header hard-fails with `401
> INVALID_TELEGRAM_AUTH` and does not fall through to Bearer).

### 2.1 `POST /api/auth/token` (new — public)

Exchanges a credential for a Bearer session token. Body (JSON), exactly one of:

| Body | Behavior |
|---|---|
| `{ "login_token": "<permanent login token, ≥32 hex>" }` | Looks up the user by `users.login_token`. |
| `{ "auth_token": "<one-time auth token>" }` | Consumes a valid, unused, unexpired row in `auth_tokens` (same semantics as `POST /auth/link`). |
| `{}` (or empty body) **with** a valid `Authorization: Bearer` or `ghestam_session` cookie | Rotates: creates a **new** session for the same user; the old one remains valid until revoked or expired. |

Validation: for `login_token`, format must be `/^[a-f0-9]{32,}$/i`, otherwise `400 INVALID_TOKEN`.
Unknown/expired/used credential → `401 INVALID_CREDENTIALS`. No/blank credential and no valid session → `401 UNAUTHORIZED`.

**200 response**

```json
{
  "token": "a3f1…64-hex-chars",
  "token_type": "Bearer",
  "expires_at": "2027-12-21T08:30:00.000Z",
  "user": { "id": 1, "name": "…", "theme": "navy", "pin_enabled": false, "…": "…" }
}
```

Send it as `Authorization: Bearer <token>` on every subsequent request. `Set-Cookie` is **not** set by this endpoint.

### 2.2 `POST /api/auth/revoke` (new — auth required)

Revokes the session used to authenticate this request (the Bearer token or the `ghestam_session` cookie). Deletes the
` sessions` row. Response `200 { "ok": true }` (also clears the cookie when the request used a cookie). Calling it with an
already-revoked/unknown token returns `401 UNAUTHORIZED`.

### 2.3 Unchanged auth routes (parity required)

| Route | Behavior |
|---|---|
| `GET /u/:token` | Permanent login link (`users.login_token`). Sets session cookie (365 d), returns SPA HTML from `ASSETS` with `<html … data-palette="{theme}">` and manifest link rewritten to `/u/{token}/manifest.webmanifest`; invalid token → 401 HTML page. Assets fetched as `GET /` with `Accept: text/html`. |
| `GET /u/:token/manifest.webmanifest` | Dynamic PWA manifest in user's theme colors; `start_url: /u/{token}`; invalid token → 404 text. |
| `GET /auth/link?token=…` | One-time auth token landing page with POST form. |
| `POST /auth/link` | Consumes one-time auth token, creates session, `302 → /` with `Set-Cookie`. |
| `POST /auth/logout` | Deletes cookie session, clears cookie, `200 { "ok": true }`. |
| `POST /auth/dev-login` | Only when `DEV_AUTH_BYPASS=true`, else `404`; body `{ userId? }`; sets cookie, returns `{ user }`. |

---

## 3. Data models (JSON shapes)

### 3.1 `User`

```json
{
  "id": 1,
  "telegram_id": 123456789,
  "chat_id": 123456789,
  "name": "کاربر قسطم",
  "monthly_income": 25000000,
  "remind_days": [3, 1, 0],
  "remind_hour": 9,
  "weekly_summary": true,
  "theme": "navy",
  "color_mode": "auto",
  "ics_token": "…32 hex…",
  "login_token": "…48 hex…",
  "overdue_reminder": true,
  "pin_enabled": false,
  "created_at": "2026-12-03T00:47:23.000Z"
}
```

- `monthly_income`: integer ≥ 0 or `null`.
- `remind_days`: descending unique integers 0–30 (default `[3,1,0]`).
- `theme`: `navy | green | teal | graphite` (default `navy`). `color_mode`: `auto | light | dark` (default `auto`).
- `overdue_reminder`: boolean (DB `users.overdue_reminder` 0/1, default `true`).
- `pin_enabled`: boolean derived from `users.pin_hash IS NOT NULL`.
- **`pin_hash` is never returned by any endpoint.** It is not part of the `User` JSON.
- `login_token` is `""` only in legacy rows before backfill (auto-generated on next Telegram upsert).

### 3.2 `Plan`

```json
{
  "id": 12,
  "user_id": 1,
  "title": "گوشی موبایل",
  "provider": "store",
  "plan_type": "installment",
  "sayadi_id": "",
  "recipient_name": "",
  "payment_info": "",
  "installment_count": 12,
  "first_due_date": "2026-09-23",
  "interval_months": 1,
  "default_amount": 3000000,
  "note": "",
  "archived": false,
  "created_at": "2026-12-03T00:47:23.000Z",
  "access_role": "owner",
  "share_ratio": 1,
  "owner_name": "کاربر قسطم"
}
```

- `provider`: `bank_loan | store | digipay | snapppay | car | other`.
- `plan_type`: `installment | check | single` (default `installment`).
  - `installment` — regular installment plan (existing behavior).
  - `check` — Sayadi check (single commitment with optional `sayadi_id`, `recipient_name`).
  - `single` — single commitment / one-off debt (e.g. borrowed money, one bill).
- `sayadi_id`: string, trimmed, 0–32 chars (default `""`).
- `recipient_name`: string, trimmed, 0–120 chars (default `""`).
- `payment_info`: string, trimmed, 0–500 chars, newlines preserved (card number / sheba / account holder) (default `""`).
- `archived`: boolean. `first_due_date`: earliest installment due date (`YYYY-MM-DD`).
- **Shared-plan additive fields (v2 Phase 4):**
  - `access_role`: `"owner" | "editor" | "viewer"`. Defaults to `"owner"` for plans owned by the caller; `"editor"` or `"viewer"` for accepted shared plans.
  - `share_ratio`: number in `[0, 1]`; `1` for owned plans, the member's `share_ratio` for shared plans.
  - `owner_name`: string; present on shared plans (owner's display name), omitted on owned plans.
  - Raw `share_token` values are **never** included in `Plan` objects.

### 3.3 `Installment`

```json
{
  "id": 34,
  "plan_id": 12,
  "due_date": "2026-12-22",
  "amount": 1349000,
  "paid_at": null,
  "snoozed_until": null,
  "plan_title": "گوشی موبایل",
  "provider": "store",
  "archived": false,
  "receipt_note": "",
  "receipt_file_id": null
}
```

- `paid_at`, `snoozed_until`: ISO timestamp string or `null`.
- `snoozed_until` is compared against Tehran local date (`YYYY-MM-DD`) in reminder logic (existing behavior).
- `receipt_note`: string (default `""`); `receipt_file_id`: string or `null` (Telegram photo `file_id`; attachable by sending a Telegram photo as described in §5.6.2). `receipt_file_id !== null` is the receipt-attached indicator.
- `has_receipt` (additive, read-only on REST responses): boolean derived as `receipt_file_id !== null`.
- Ordered by `due_date ASC, id ASC`.

### 3.4 `PlanShare`

DB table `plan_shares`: `id`, `plan_id`, `share_token` (unique, URL-safe random), `member_user_id` (nullable), `member_label`, `share_ratio` (real, `CHECK (share_ratio >= 0 AND share_ratio <= 1)`, default 0.5), `role` (`viewer | editor`), `created_at`. Partial unique index `idx_plan_shares_plan_member` on `(plan_id, member_user_id) WHERE member_user_id IS NOT NULL` prevents duplicate membership per plan.

```json
{
  "id": 7,
  "plan_id": 12,
  "share_token": "…only for owner…",
  "share_url": "https://example.workers.dev/share/…only for owner…",
  "member_user_id": 2,
  "member_name": "نام عضو",
  "member_label": "همکار",
  "share_ratio": 0.5,
  "role": "editor",
  "created_at": "2026-12-23T08:30:00.000Z"
}
```

- `share_token` is an invite secret. It is returned **only** in the owner's `POST /api/plans/:id/shares` and `GET /api/plans/:id/shares` responses. It and `share_url` are omitted for `editor` share listings and from `/api/shares/:token/accept` responses.
- `member_user_id` is `null` until claimed; `member_name` comes from `users.name` once accepted.
- Roles are strictly `owner` (plan creator) | `editor` (read/write plan + installments, list shares without tokens) | `viewer` (read-only).

### 3.5 `Backup`

`GET /api/backup/export` returns `version: 2`, `exported_at`, `settings`, `plans[]` (each plan includes its v2 fields and
`installments[]` with `due_date`, `amount`, `paid_at`, `receipt_note`, `receipt_file_id`). **Only plans owned by the caller**
are exported (accepted shared plans are excluded). `POST /api/backup/import`
requires `version: 1` or `2` (missing/other → 400 `VALIDATION_ERROR`); missing v2 fields fall back to defaults
(`plan_type: "installment"`, `""` strings, `receipt_file_id: null`). Import remains additive (never deletes existing
data). The entire payload is validated before any write: every plan and installment row must be valid (strict
`YYYY-MM-DD` due dates, integer amounts, `paid_at` null or ISO-8601 UTC — legacy SQLite `YYYY-MM-DD HH:MM:SS` values are
normalized to `.000Z`). Invalid rows are rejected with 400 `VALIDATION_ERROR` instead of being skipped, so validation
failures leave the database unchanged; writes use compensating cleanup so a write failure does not leave partial plans.

---

## 4. Endpoint reference

### 4.1 Public / infrastructure

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | `200 { "ok": true, "devAuthBypass": false }` |
| POST | `/telegram/webhook` | Header `X-Telegram-Bot-Api-Secret-Token` must equal `WEBHOOK_SECRET`, else 403. Commands `/start`, `/month`, `/next`, `/link`; callbacks `paid:<id>`, `snooze:<id>`, `qadd:<encoded>`, `qcancel`; natural-language quick-add. Unchanged. |
| GET | `/ics/:token` | iCalendar feed for `users.ics_token` (RFC 5545, Tehran `Asia/Tehran` VTIMEZONE, 1-day-before VALARM). Unchanged. |
| GET | `/u/:token` | See §2.3 |
| GET | `/u/:token/manifest.webmanifest` | See §2.3 |
| GET/POST | `/auth/link` | See §2.3 |
| POST | `/auth/dev-login`, `/auth/logout` | See §2.3 |
| POST | `/api/auth/token` | See §2.1 |
| * | anything else non-`/api` | Served from `ASSETS` binding (SPA fallback), 404 text if no `ASSETS`. |
| Scheduled | cron `0 * * * *` | `runHourlyReminders` in Tehran time — parity required. |

### 4.2 Authenticated API summary

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/me` | ✔ | Current user + `devAuthBypass` |
| GET | `/api/plans` | ✔ | Plans (owned + accepted shared) and their installments |
| GET | `/api/plans/:id` | ✔ | Single plan + installments (owner, editor or viewer) |
| GET | `/api/analytics` | ✔ | Shared financial intelligence: monthly load, debt freedom, relief milestones |
| POST | `/api/plans` | ✔ | Create plan |
| PATCH | `/api/plans/:id` | ✔ | Update plan (owner/editor) |
| DELETE | `/api/plans/:id` | ✔ | Delete plan (owner only; cascades installments and shares) |
| POST | `/api/plans/:id/shares` | ✔ | Create share invite (owner only) |
| GET | `/api/plans/:id/shares` | ✔ | List shares (owner sees tokens; editor sees stripped rows; viewer `403`) |
| DELETE | `/api/plans/:id/shares/:shareId` | ✔ | Revoke share (owner only) |
| POST | `/api/shares/:token/accept` | ✔ | Accept a share invite as the authenticated user |
| PATCH | `/api/installments/:id` | ✔ | Mark paid/unpaid, change amount/due date, receipt fields (owner/editor) |
| PATCH | `/api/settings` | ✔ | Theme, color mode, name, income, reminders |
| POST | `/api/settings/pin` | ✔ | Set / change privacy PIN |
| DELETE | `/api/settings/pin` | ✔ | Remove privacy PIN |
| POST | `/api/auth/verify-pin` | ✔ | Check PIN (UI lock screen) |
| POST | `/api/auth/revoke` | ✔ | Revoke current session / Bearer token |
| POST | `/api/ics/regenerate` | ✔ | New `ics_token` |
| POST | `/api/login-link/regenerate` | ✔ | New `login_token` (invalidates old `/u/:token` links) |
| GET | `/api/backup/export` | ✔ | JSON backup |
| POST | `/api/backup/import` | ✔ | Import backup (additive) |

---

## 5. Endpoint details

### 5.1 `GET /api/me`
`200 { "user": User, "devAuthBypass": boolean }`.

### 5.2 `GET /api/plans`
`200 { "plans": Plan[], "installments": Installment[] }` — accessible plans (owned plus accepted shared plans) ordered
`archived ASC, created_at DESC, id DESC`; installments across all accessible plans. Owned plans carry
`access_role: "owner", share_ratio: 1`; shared plans carry their `access_role`, `share_ratio` and `owner_name`.
Raw `share_token` values are never included.

### 5.2.1 `GET /api/plans/:id`
`200 { "plan": Plan, "plans": [Plan], "installments": Installment[] }` for any plan the caller owns or has accepted.
Shared plans include `access_role` (`editor`/`viewer`), `share_ratio`, `owner_name`. Unknown, unrelated or revoked plans →
`404 NOT_FOUND`. Invalid `:id` → `400 VALIDATION_ERROR`. Every response is `Cache-Control: no-store`.

### 5.3 `POST /api/plans`

Request fields:

| Field | Type | Required | Rules |
|---|---|---|---|
| `title` | string | ✔ | trimmed, 1–120 chars |
| `next_due_date` \| `first_due_date` | string | ✔ | valid `YYYY-MM-DD`; `next_due_date` wins if both sent |
| `provider` | string | — | one of valid providers; default `other` (unknown → `other`) |
| `plan_type` | string | — | `installment` (default) \| `check` \| `single`; anything else → 400 `VALIDATION_ERROR` |
| `default_amount` | integer | ✔ | > 0, safe integer |
| `installment_count` | integer | ✔ for `installment` | 1–120. For `check`/`single`: must be omitted or `1` (default `1`) |
| `paid_count` | integer | — | default `0`; `0 ≤ paid_count < installment_count`. For `check`/`single`: must be omitted or `0` |
| `interval_months` | integer | — | default `1`; `installment`: 1–12. For `check`/`single`: must be omitted or `1` |
| `remaining_amounts` | integer[] | — | only for `installment`; each > 0, applied to unpaid slots in order |
| `note` | string | — | trimmed, ≤ 500 chars |
| `sayadi_id` | string | — | trimmed, ≤ 32 chars |
| `recipient_name` | string | — | trimmed, ≤ 120 chars |
| `payment_info` | string | — | trimmed, ≤ 500 chars, newlines kept |

- `check`/`single` plans generate exactly one unpaid installment of `default_amount` on the anchor date; `first_due_date`
  equals that date.
- `installment` plans keep the existing in-progress generation semantics (`generateInProgressInstallments`).
- `201 { "planId": number, "plans": Plan[], "installments": Installment[] }`.
- Errors: 400 `VALIDATION_ERROR` (preserve existing Persian messages where the rule already existed).
- Strict input: numeric fields must be JSON integers (booleans, numeric strings and decimals are rejected); dates must
  match `YYYY-MM-DD` exactly (no truncation of datetimes/trailing text); `remaining_amounts`, if present, must be an array.

### 5.4 `PATCH /api/plans/:id`

| Field | Rules |
|---|---|
| `title` | trimmed non-empty string (≤ 120) |
| `provider` | valid provider (ignored otherwise, as before) |
| `note` | string (≤ 500) |
| `archived` | boolean |
| `plan_type` | `installment \| check \| single`; invalid → 400 |
| `sayadi_id` | string ≤ 32 (empty string clears) |
| `recipient_name` | string ≤ 120 (empty string clears) |
| `payment_info` | string ≤ 500 (empty string clears) |

`200 { "plans": Plan[], "installments": Installment[] }` (accessible lists). Invalid `:id` → 400; not found / unrelated →
404 `NOT_FOUND`; caller role `viewer` → `403 FORBIDDEN`. Owners and `editor` members may patch. Body must be a JSON object (malformed JSON / `null` / arrays → 400 `VALIDATION_ERROR`). Scalar fields with wrong type
(including empty/non-string `title`, non-string `note`, non-boolean `archived`) → 400; unknown top-level fields are
ignored (legacy parity), and unknown `provider` values are ignored as noted above.

### 5.5 `DELETE /api/plans/:id`
`200 { "plans": Plan[], "installments": Installment[] }`; `404` if not found / unrelated, `403 FORBIDDEN` for non-owner
members. Only the owner may delete. Installments and `plan_shares` rows are removed together; all shared access is
immediately revoked.

### 5.6 `PATCH /api/installments/:id`

| Field | Rules |
|---|---|
| `amount` | integer > 0 |
| `due_date` | valid `YYYY-MM-DD` |
| `paid` | `true`: set `paid_at = COALESCE(paid_at, now)`, clear `snoozed_until`; `false`: `paid_at = NULL` |
| `receipt_note` | string, trimmed, ≤ 500 chars (`""` clears) |
| `receipt_file_id` | string ≤ 256 chars, or `null` to clear |

`200 { "plans": Plan[], "installments": Installment[] (accessible lists), "planCompleted": boolean, "completedPlanTitle": string | null }`.
Validation errors → 400 `VALIDATION_ERROR`; not found/unrelated → 404 `NOT_FOUND`; caller role `viewer` → `403 FORBIDDEN`.
Owners and `editor` members may patch installments on the plan. Body must be a JSON object
(malformed JSON / `null` / arrays → 400); `amount` must be a JSON integer, `paid` (if present) must be boolean.

### 5.6.1 Shared-plan endpoints & RBAC

Access resolution for any plan-scoped request: if `plans.user_id = caller` the caller is `owner`; otherwise a `plan_shares`
row with `plan_id` and `member_user_id = caller` grants `editor` or `viewer`. No relationship → `404 NOT_FOUND` (never
leaks plan existence); insufficient role → `403 FORBIDDEN`. Client-supplied `user_id` fields are ignored.

| Role | Read plan/installments | PATCH plan/installment | List shares | Create/delete shares | Delete plan |
|---|---|---|---|---|---|
| `owner` | ✔ | ✔ | ✔ (with tokens) | ✔ | ✔ |
| `editor` | ✔ | ✔ | ✔ (no tokens) | ✖ `403` | ✖ `403` |
| `viewer` | ✔ | ✖ `403` | ✖ `403` | ✖ `403` | ✖ `403` |

**`POST /api/plans/:id/shares`** (owner only)

Body fields: `member_label` (string, optional, default `""`, trimmed ≤ 120), `share_ratio` (number in `[0, 1]`, optional,
default `0.5`), `role` (`"viewer"` default, or `"editor"`). Wrong types/ranges → `400 VALIDATION_ERROR`.
Response `201`: top-level share fields **and** nested `share`, including `share_token` (cryptographically random URL-safe
token) and `share_url` (`${request origin}/share/${share_token}`). `member_user_id` starts `null`, `created_at` is
ISO-8601 UTC.

**`GET /api/plans/:id/shares`** — `200 { "shares": PlanShare[] }` ordered `created_at ASC, id ASC`, joined with
`member_name` for claimed rows. Owners receive `share_token` + `share_url`; editors receive the same rows **without**
`share_token`/`share_url`; viewers get `403 FORBIDDEN`.

**`DELETE /api/plans/:id/shares/:shareId`** (owner only) — `200 { "ok": true }`. The share must belong to `:id`; missing →
`404 NOT_FOUND`. Revokes access immediately.

**`POST /api/shares/:token/accept`** (any authenticated caller; body ignored)

- Unknown token → `404 NOT_FOUND`.
- Plan owner trying to accept their own share → `409 CONFLICT`.
- Token already claimed by the same caller → idempotent `200` with `already_member: true`.
- Token claimed by another user, or caller already has access to the same plan → `409 CONFLICT`.
- Success: `200 { "share": PlanShare (without share_token/share_url), "plan": Plan (with access_role, share_ratio, owner_name), "already_member": false }`.

### 5.6.2 Telegram photo receipts

No binary or R2 receipt storage is used: the Worker stores only Telegram's `file_id` string in
`installments.receipt_file_id` (and sanitized caption in `receipt_note` up to 500 chars). The actor is always resolved from
the verified Telegram user, never from caption/body input.

- Sending a photo in the bot chat:
  - Caption containing `#<installment_id>` (Persian digits accepted): if the sender has `owner` or `editor` access to that
    installment's plan, the highest-resolution photo `file_id` is attached immediately and the bot confirms. Foreign,
    viewer-only or unknown ids are not mutated; the flow falls back to the picker.
  - Otherwise the bot replies to the photo message with up to 6 editable installments (unpaid prioritized, then recently
    paid), as inline buttons with `callback_data: "rcpt:<installment_id>"`.
- Tapping `rcpt:<installment_id>`:
  - Re-verifies `owner`/`editor` access for the tapping user; viewer/foreign/unknown targets answer with
    `قسط پیدا نشد.` and perform zero DB mutation.
  - The `file_id` is extracted **only** from `callback_query.message.reply_to_message.photo` (highest resolution), never
    from callback data. Missing photo → `عکس رسید پیدا نشد.` with no mutation.
  - On success: updates `receipt_file_id` (+ `receipt_note` when a non-empty caption exists), answers the callback and
    edits the picker message into a Persian confirmation. Repeated photos overwrite the previous `file_id`.

### 5.7 `PATCH /api/settings`

Accepts any subset of: `theme` (`navy|green|teal|graphite`), `color_mode` (`auto|light|dark`), `name` (non-empty string),
`monthly_income` (integer ≥ 0 or `null`), `remind_days` (int[] 0–30, deduped, sorted desc), `remind_hour` (int 0–23),
`weekly_summary` (boolean), `overdue_reminder` (boolean). Invalid values → 400 `VALIDATION_ERROR` with existing messages.
Body must be a JSON object (malformed JSON / `null` / arrays → 400); scalar fields with wrong type and non-array
`remind_days` → 400. `remind_days` array entries that are not integers in 0–30 are filtered out (legacy parity).
`200 { "user": User }`.

### 5.8 Privacy PIN (new)

Hashing: Web Crypto `PBKDF2` with `SHA-256`, 16-byte random per-user salt, 100 000 iterations, 256-bit derived key.
Stored in `users.pin_hash` as `pbkdf2_sha256$<iterations>$<salt_base64>$<hash_base64>` (`base64` standard, salted
per user; re-setting a PIN always generates a fresh salt). Verification is constant-time and also accepts legacy-free parsing.
PIN format: 4–8 digits (Persian or ASCII digits, normalized to ASCII).

**`POST /api/settings/pin`** — body `{ "pin": "4821", "current_pin": "1111"? }`
- `pin` must match `^\d{4,8}$` after normalization → otherwise `400 VALIDATION_ERROR` with a Persian message (e.g. «رمز باید بین ۴ تا ۸ رقم باشد.»).
- If the user already has a PIN, `current_pin` is required and must verify → missing: `403 FORBIDDEN` (`code: "PIN_REQUIRED"`),
  wrong: `403 PIN_INVALID`. If no PIN is set, `current_pin` is ignored.
- Success: `200 { "ok": true, "pin_enabled": true }`.

**`DELETE /api/settings/pin`** — body `{ "current_pin": "4821" }` (required only if a PIN is currently set)
- Wrong/missing `current_pin` when PIN is set → `403 PIN_INVALID` / `403 PIN_REQUIRED`.
- No PIN set → idempotent `200 { "ok": true, "pin_enabled": false }`.
- Success: `200 { "ok": true, "pin_enabled": false }` (clears `users.pin_hash`).

**`POST /api/auth/verify-pin`** — body `{ "pin": "4821" }` (requires normal authentication)
- `200 { "valid": boolean }`; if the user has no PIN → `200 { "valid": true }`. Malformed `pin` → `200 { "valid": false }`.
- No lockout in Phase 1 (documented as Phase 2 hardening); the PIN is never echoed back or logged.

### 5.9 Regeneration & backup (unchanged unless noted)
- `POST /api/ics/regenerate` → `200 { "ics_token": "<32 hex>" }`.
- `POST /api/login-link/regenerate` → `200 { "login_token": "<48 hex>" }`.
- `GET /api/backup/export` → §3.5.
- `POST /api/backup/import` → body backup (`plans` 1–200); returns `200 { "importedCount": number, "plans": Plan[], "installments": Installment[] }`. Existing validation messages/statuses preserved.

### 5.10 `GET /api/analytics` (new — authenticated)

Returns the shared financial intelligence payload for the authenticated user. Authentication follows §2 (Bearer token,
session cookie, Telegram `X-Telegram-Init-Data`, or local dev bypass); unauthenticated requests → `401 UNAUTHORIZED`.
Every response includes `Cache-Control: no-store`.

**Scope:** Only the caller's **owned**, **non-archived** plans and their installments participate; accepted shared plans
are excluded (analytics and backup export remain owner-scoped). Archived plans (and their installments) are excluded from
both monthly load and debt-freedom calculations. Money values are integer Toman; dates are Gregorian ISO `YYYY-MM-DD`;
timestamps are ISO-8601 UTC.

**200 response (`AnalyticsResponse`)**

```json
{
  "generated_at": "2026-12-23T08:30:00.000Z",
  "today_iso": "2026-12-23",
  "monthly_income": 25000000,
  "red_month_threshold": 0.5,
  "months": [
    {
      "month_key": "1405-10",
      "label": "دی ۱۴۰۵",
      "jalali_year": 1405,
      "jalali_month": 10,
      "total_amount": 9500000,
      "paid_amount": 3000000,
      "unpaid_amount": 6500000,
      "installment_count": 3,
      "income_ratio": 0.38,
      "status": "warning",
      "is_red_month": false
    }
  ],
  "freedom": {
    "is_debt_free": false,
    "debt_free_date": "2027-03-21",
    "debt_free_jalali": "۱ فروردین ۱۴۰۶",
    "days_remaining": 88,
    "total_remaining_debt": 11000000,
    "total_paid_debt": 3000000,
    "progress_percent": 21,
    "next_relief": {
      "month_key": "1406-01",
      "label": "فروردین ۱۴۰۶",
      "freed_amount": 5000000,
      "finished_plan_titles": ["گوشی موبایل"]
    },
    "relief_milestones": [
      {
        "month_key": "1406-01",
        "label": "فروردین ۱۴۰۶",
        "freed_amount": 5000000,
        "finished_plan_titles": ["گوشی موبایل"]
      }
    ]
  }
}
```

**Fields and rules**

| Field | Rules |
|---|---|
| `generated_at` | Server UTC time (`new Date().toISOString()`). |
| `today_iso` | Current date in Asia/Tehran (`YYYY-MM-DD`). |
| `monthly_income` | `User.monthly_income` (integer ≥ 0 or `null`). |
| `red_month_threshold` | Always `0.5`. |
| `months` | Exactly 12 consecutive Jalali months starting at the current Tehran Jalali month (`month_key` = `YYYY-MM`, zero-padded month). Installments are grouped by the Jalali month of `due_date` (handles leap-year Esfand 29/30). `total_amount` = sum of all installments in the month; `paid_amount` = sum with `paid_at !== null`; `unpaid_amount = total_amount - paid_amount`; `installment_count` = number of installments. `label` is Persian month name + Persian-digit Jalali year (e.g. `دی ۱۴۰۵`). |
| `income_ratio` | `round4(total_amount / monthly_income)` when `monthly_income` is a positive number; otherwise `null`. |
| `status` | If `income_ratio` is `null` → `safe`. Else `< 0.35` → `safe`; `0.35 ≤ ratio ≤ 0.50` → `warning`; `> 0.50` → `danger`. |
| `is_red_month` | `true` iff `income_ratio !== null && income_ratio > 0.5` (matches `status === "danger"`). |
| `freedom.is_debt_free` | `true` when no active installment is unpaid. |
| `freedom.debt_free_date` | Latest `due_date` among active unpaid installments, or `null` if debt-free. |
| `freedom.debt_free_jalali` | Persian long Jalali date of `debt_free_date` (e.g. `۱ فروردین ۱۴۰۶`), or `null`. |
| `freedom.days_remaining` | Whole days from `today_iso` to `debt_free_date`, clamped to `≥ 0`; `0` when debt-free. |
| `freedom.total_paid_debt` / `total_remaining_debt` | Sum of paid / unpaid amounts across active installments. |
| `freedom.progress_percent` | Integer `0..100`: `round(paid / (paid + remaining) * 100)`; `100` when there is no debt at all. |
| `freedom.relief_milestones` | For each active plan with unpaid installments: the Jalali month **after** its final unpaid installment is the month where `default_amount` is freed. Plans sharing that relief month are grouped (sum `freed_amount`, ordered `finished_plan_titles`), milestones sorted chronologically by `month_key`. |
| `freedom.next_relief` | Earliest relief milestone whose `month_key` is `>=` the current Tehran Jalali month, or `null` if none. |

**Simulation semantics (shared client/server engine, no REST endpoint yet):** `simulateNewPlan` overlays a hypothetical
plan's installments (generated with the same Jalali month stepping as `POST /api/plans`, with `interval_months`) onto
copies of the current buckets, recomputes `total_amount`, `unpaid_amount`, `income_ratio`, `status`, and `is_red_month`,
and returns `months`, `red_months_count`, `new_red_months_count` (months that became red), `max_ratio` (max non-null
`income_ratio`, else `null`), and `verdict`: `caution` when `monthly_income` is `null` or `≤ 0`; else `risky` when
`red_months_count > 0` (`max_ratio > 0.5`); else `caution` when `max_ratio >= 0.35`; else `safe`.

---

## 6. Worker routing rules (parity)

1. Hono app with routes registered in this order: `/api/health` → `/telegram/webhook` → `/ics/:token` →
   `/u/:token/manifest.webmanifest` → `/u/:token` → `/auth/link` (GET, POST) → `/auth/dev-login` → `/auth/logout` →
   `/api/auth/token` (public) → `app.use("/api/*", authMiddleware)` → `/api/auth/revoke`, `/api/auth/verify-pin`,
   `/api/me`, `/api/plans*` (including `/api/plans/:id` and `/api/plans/:id/shares*`), `/api/shares/:token/accept`,
   `/api/installments/:id`, `/api/settings*`, `/api/ics/regenerate`,
   `/api/login-link/regenerate`, `/api/backup/*` → `/api/*` JSON 404 fallback → catch-all `ASSETS.fetch` (404 text if no `ASSETS`).
   `/api/auth/token` and `/api/health` must be registered **before** `app.use("/api/*", authMiddleware)`.
   `/api/auth/token` middleware sets `Cache-Control: no-store`; authenticated `/api/*` responses use a `no-store` middleware
   registered before the auth middleware.
2. `scheduled(controller, env, ctx)`: creates the Telegram client (`BOT_TOKEN`, `DEV_MOCK_TELEGRAM === "true"`) and calls
   `ctx.waitUntil(runHourlyReminders(env.DB, tg, scheduledTime))`. Cron `0 * * * *`.
3. Env bindings: `DB` (D1), `ASSETS` (static assets `./dist`), `AI` (Workers AI, Phase 4 use), `APP_URL` (var),
   secrets `BOT_TOKEN`, `WEBHOOK_SECRET`, optional dev vars `DEV_AUTH_BYPASS`, `DEV_MOCK_TELEGRAM`.

---

## 7. Phase 1 client requirements (Web / PWA)

- Persian RTL, `Vazirmatn` font, Persian numerals, Jalali calendar; `/u/:token` sets `data-palette` on `<html>` and
  theme/color mode come from `GET /api/me`.
- `index.html` in `dist/` must contain `<html lang="fa" dir="rtl">` and `<link rel="manifest" href="/manifest.webmanifest">`
  so the Worker login route can rewrite them.
- Auth bootstrap: on load call `GET /api/me`; if `401`, show login guidance (open via Telegram bot link). When running
  inside Telegram WebApp (`window.Telegram.WebApp.initData`), send it as `X-Telegram-Init-Data` on every API request.
- Quick Blur (header eye button): masks every Toman amount (e.g. `•••,••• تومان`); persisted locally.
- PIN Lock: if `user.pin_enabled`, show lock overlay on load/unlock (and on re-focus); verify via `POST /api/auth/verify-pin`.
  Settings allows set/change/remove PIN via the three PIN endpoints.
- Plans UI supports `installment`, `check` (`sayadi_id`, `recipient_name`), `single`, and copyable `payment_info`.
- Settings: theme, color mode, monthly income, remind days/hour, weekly summary, ICS link (copy/regenerate), permanent
  login link (copy/regenerate), JSON backup export/import, privacy PIN, and logout (session revoke).
- **Safe offline-first Service Worker (Phase 4):** `/sw.js` may cache only the static app shell and public/built assets
  (`/`, `/index.html`, `/manifest.webmanifest`, `/icons/*`, `/assets/*`). It MUST never cache `/api/*`, `/auth/*`, `/u/*`,
  `/ics/*`, `/telegram/*`, `/share/*`, non-GET requests, cross-origin requests, requests with `Authorization`, or
  responses with `Cache-Control: no-store`/`private`/`no-cache`, `Set-Cookie`, or `Authorization`. Navigation requests use
  network-first with cached `/index.html` fallback offline; hashed assets use cache-first with cacheable `200 OK` basic
  responses only. On logout, session revoke/401, or PIN lock, the client posts `{ type: 'CLEAR_RUNTIME_CACHES' }` to the
  active worker to purge non-shell runtime caches; an offline status banner is shown from `online`/`offline` events.

## 8. Open items / change process

- Any contract change must be proposed to `ghestam-owner` (written in `docs/reviews/mobile-api-review.md` for mobile)
  and is not effective until the owner updates this document.
- Deferred to later phases: receipt upload/file_id write UI (web), binary receipt storage (R2), offline sync
  metadata (`updated_at`, client ids, conflict resolution), PIN attempt lockout (429), Workers AI voice/SMS parsing,
  payment reminders with card info and `/pay`.

### Change log
| Date | Version | Change | Approved by |
|---|---|---|---|
| 2026-12-21 | v2 Phase 1 | Initial v2 contract: Bearer auth, PIN, plan v2 fields, error codes, receipt fields | ghestam-owner |
| 2026-12-22 | v2 Phase 1 (QA fixes) | Documented strict validation (dates/numbers/JSON-object bodies), atomic backup import requiring `version` 1/2 with full pre-validation, `/api/*` JSON 404 fallback + `no-store` on `/api/auth/token`, legacy `remind_days` filtering | ghestam-owner |
| 2026-12-23 | v2 Phase 2 (Step 2) | Added `GET /api/analytics` (auth, `no-store`, 12-month Jalali monthly load, income thresholds, debt-freedom summary + relief milestones) and shared simulation rules | ghestam-owner |
| 2026-12-23 | v2 Phase 4 (Steps 6) | Added `GET /api/plans/:id`, shared-plan endpoints (`POST/GET/DELETE /api/plans/:id/shares`, `POST /api/shares/:token/accept`), owner/editor/viewer RBAC matrix, additive `access_role`/`share_ratio`/`owner_name` fields, owner-scoped analytics/backup note, and Telegram photo receipt flow (`receipt_file_id` via `file_id`, no binary storage) | ghestam-owner |
| 2026-12-24 | v2 Phase 4 freeze | Verified Phase 2–4 endpoints, receipt fields, Bearer auth, ISO UTC timestamps and `{ error, code }` envelope for Android readiness; added client secret-handling rule (M-R5) and safe static-only Service Worker cache/purge policy; frozen locally pending approval for remote deploy/migration | ghestam-owner |
