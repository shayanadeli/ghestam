# Ghestam v2 — Phase Plan (living document)

Owner: `ghestam-owner`. Status: **Phases 1–4 complete, verified & frozen locally (2026-12-24); Phase 5 (standalone Android app) is the next milestone.** Remote deploy / remote D1 migration still require explicit owner + user approval.
Red lines: additive-only migrations, no production deploy / remote migration without owner + user approval, secrets never
committed or logged, REST API mobile-ready (Bearer + Cookie + Telegram initData), English code/docs, Persian user reports.

## Phase 1 — Clean Reconstruction, v2 Schema, Mobile-Ready API & Core Web Foundation — **Complete**

| # | Workstream | Owner | Files | Outcome |
|---|---|---|---|---|
| 1 | Root config, toolchain, API contract | ghestam-owner | `wrangler.toml`, `package.json`, `tsconfig*.json`, `vite.config.ts`, `.gitignore`, `docs/API_CONTRACT.md`, `docs/PHASE_PLAN.md`, `migrations/0004_v2_upgrades.sql` | Complete; contract and additive migration frozen |
| 2 | Backend reconstruction + v2 API | ghestam-backend | `src/worker/**`, `src/shared/**`, `migrations/0001..0004*.sql` | Complete; Hono routes, D1 access, auth/session/PIN/backup parity; `typecheck:worker` + dry-run pass |
| 3 | Mobile readiness review | ghestam-mobile | `docs/reviews/mobile-api-review.md` | Complete; mobile gaps classified (0 blocker) |
| 4 | Web / Mini App / PWA foundation | ghestam-web | `index.html`, `src/web/**`, `public/**` | Complete; dashboard, plans (installment/check/single), Quick Blur, PIN lock, settings, themes, Jalali UI |
| 5 | Local verification & security audit | ghestam-qa | `tests/**`, `docs/reviews/qa-phase1-report.md` | Complete; local D1 migrations/seed verified, automated tests, dry-run and git hygiene clean |

### Phase 1 decisions
- **D1 (2026-12-21):** Hono pinned to `^4.13` (bundle was built on Hono 4) for maximum parity; Wrangler 4, Vite 8, Tailwind 4, TypeScript 7.
- **D2 (2026-12-21):** Bearer tokens reuse the existing `sessions` table (no schema change); revoke = delete session row.
- **D3 (2026-12-21):** PIN is a UI lock verified server-side; it never replaces API authentication. Hash = PBKDF2-SHA256, 100k iterations, 16-byte per-user salt.
- **D4 (2026-12-21):** API error envelope is `{ error, code }` — existing Persian `error` preserved, stable English `code` added.
- **D5 (2026-12-21):** Offline/sync metadata deferred; mobile Phase 1 review may request additive fields for later phases.
- **D6 (2026-12-21):** `migrations/0004_v2_upgrades.sql` approved as additive; original typo `warngler.toml` replaced by `wrangler.toml`.
- **D7 (2026-12-23):** `migrations/0004_v2_upgrades.sql` frozen (hardened with `share_ratio` range CHECK `0..1` and unique partial index `(plan_id, member_user_id)`); not yet applied to production.
- **D8 (2026-12-23):** Reminders use sentinel `days_before = -1` in `reminders_sent` intentionally: each installment receives a single overdue notice (once per installment), not daily spam.

### Phase 1 outcome (2026-12-22)
- Worker + web/Mini App implementation completed directly by `ghestam-owner`; local D1 migrations `0001–0004` verified on fresh isolated state.
- QA initial **PASS WITH FINDINGS** (0 Blocker/High, 1 Medium, 6 Low) fixed by owner; QA re-audit **PASS** (all QA-01..QA-07 fixed/verified).
- Final local gates: `npm run typecheck`, `npm run build`, `npm test` (69 tests at freeze), `npm run deploy:dry-run`, default local migrations no-op.
- Legacy `index.js` removed (preserved in Git history); Worker fallback HTML uses a system font stack.

## Phase 2 — Financial Analytics, Debt-Free Countdown & Simulator — **Complete**

- Shared analytical engine in `src/shared/analytics.ts` and authenticated `GET /api/analytics` (12 consecutive Jalali months, income ratios/status/red months, debt-freedom date/progress, relief milestones) documented in `docs/API_CONTRACT.md` §5.10.
- Shared `simulateNewPlan` logic for hypothetical plans; web analytics view, debt-free countdown card, income notice, 12-month chart, month detail, and installment simulator UI.
- Contract note: analytics is owner-scoped, excludes archived/shared plans, returns `Cache-Control: no-store`, persian labels with ISO UTC `generated_at`; unit coverage in `tests/analytics.test.ts`.

## Phase 3 — Overdue Reminders, `/pay` & AI Quick-Add — **Complete**

- Hourly Tehran-synced reminders with per-installment overdue sentinel (`days_before = -1`), snooze handling, weekly summary and completion notices; Telegram `/pay` command with copyable payment info.
- Telegram voice and bank-SMS natural-language quick-add via Workers AI with deterministic fallback (`src/worker/ai.ts`, `src/shared/quick-parse.ts`), confirmation/cancel callbacks.
- Contract/worker parity preserved; coverage in `tests/reminders.test.ts`, `tests/messages.test.ts`, `tests/ai.test.ts`, and local worker integration tests.

## Phase 4 — Shared Plans, Receipts & Safe Offline-First PWA — **Complete (frozen 2026-12-24)**

- **Shared plans / RBAC:** `GET /api/plans/:id`, `POST /api/plans/:id/shares`, `GET /api/plans/:id/shares`, `DELETE /api/plans/:id/shares/:shareId`, `POST /api/shares/:token/accept`. Owner/editor/viewer matrix enforced server-side; `share_token`/`share_url` never exposed to editors or in `Plan`; stranger/revoked access returns `404 NOT_FOUND`.
- **Web shared plans UX:** `/share/:token` invite capture preserved through login, invite acceptance, owner/member share sheet, role-aware edit controls and member management.
- **Receipt fields & Telegram photo flow:** `receipt_note` and `receipt_file_id` on installments (no binary/R2 storage); Telegram photo receipt picker/`#<installment_id>` caption attach flow restricted to owner/editor; web receipt note edit and read-only receipt indicators.
- **Safe offline PWA:** `public/sw.js` versioned cache `ghestam-shell-v2`; pure mirrored policy in `src/shared/sw-policy.ts`. Strict denylist for `/api/`, `/auth/`, `/u/`, `/ics/`, `/telegram/`, `/share/`, non-GET, cross-origin, `Authorization`, and `no-store`/`private`/`Set-Cookie` responses. Allowlist only hashed/static assets and SPA shell navigations with `/index.html` fallback. `install` precaches the core shell + `skipWaiting`; `activate` prunes old `ghestam-*` caches + `clients.claim`; `message` handles `CLEAR_RUNTIME_CACHES` and `SKIP_WAITING`.
- **Client integration:** guarded SW registration in `src/web/pwa.ts` (HTTPS/localhost only, never throws in unsupported webviews); runtime cache purge sent on logout, session revoke/401 and PIN lock; logout action in Settings; Persian offline status banner driven by online/offline events; lock screen remains rendered in isolation while offline.
- **Verification:** policy/SW tests in `tests/sw-policy.test.ts`; `typecheck`, `build` (with `dist/sw.js` copied from `public/sw.js`), `test`, `deploy:dry-run`, and git ignore audit all pass.
- **Contract/docs:** `docs/API_CONTRACT.md` Phase 2–4 endpoints, receipts, auth, timestamps, envelope and PWA cache policy verified; `docs/reviews/mobile-api-review.md` carries a Phase 4 Android-readiness addendum.

## Phase 5 — Next Milestone: Standalone Android Mobile App (Flutter vs. Kotlin)

- Decide framework at Phase 5 kickoff: **Kotlin + Jetpack Compose** (direct Keystore/EncryptedSharedPreferences/WorkManager access) vs. **Flutter** (single Dart codebase, `flutter_secure_storage`, Drift/sqflite). Nothing in the frozen Phase 1–4 contract favors one over the other.
- Client baseline is ready in `docs/API_CONTRACT.md`: Bearer onboarding/rotation/revoke, `{ error, code }` envelope, integer Toman, ISO UTC timestamps, date-only due dates, analytics, shared plans RBAC, and receipt fields (`receipt_file_id` is Telegram-only for now; Android edits `receipt_note` only).
- Still deferred to Phase 5+ (see mobile review DEFER D-1..D-7): offline sync metadata/idempotency keys, binary receipt upload, PIN rate-limit/lockout (`429`), CORS, push notifications, API capability versioning, and framework choice.
- Production deploy / remote D1 migration remains blocked until explicit owner + user approval.

## Out of scope for Phase 1 (delivered later or still deferred)
- Delivered in Phases 2–4: `/api/analytics`, debt-free countdown, simulator, overdue reminders, `/pay`, AI quick-add, plan shares/receipts, safe static-only Service Worker PWA.
- Still deferred: production deploy / remote D1 migration (requires approval), binary receipt upload/R2, offline sync metadata, Android app implementation (Phase 5).
