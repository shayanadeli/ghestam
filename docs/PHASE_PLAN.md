# Ghestam v2 — Phase Plan (living document)

Owner: `ghestam-owner`. Status: **Phase 1 complete, frozen & committed locally — PASS (QA re-audit 2026-12-22); awaiting approval for remote deploy / remote migration** (started 2026-12-21).
Red lines: additive-only migrations, no production deploy / remote migration without owner + user approval, secrets never
committed or logged, REST API mobile-ready (Bearer + Cookie + Telegram initData), English code/docs, Persian user reports.

## Phase 1 — Clean Reconstruction, v2 Schema, Mobile-Ready API & Core Web Foundation

| # | Workstream | Owner | Files | Acceptance criteria |
|---|---|---|---|---|
| 1 | Root config, toolchain, API contract | ghestam-owner | `wrangler.toml`, `package.json`, `tsconfig*.json`, `vite.config.ts`, `.gitignore`, `docs/API_CONTRACT.md`, `docs/PHASE_PLAN.md`, `migrations/0004_v2_upgrades.sql` | Configs valid, deps installed, contract approved |
| 2 | Backend reconstruction + v2 API | ghestam-backend | `src/worker/**`, `src/shared/**`, `migrations/0001..0004*.sql` | Full parity with `index.js`; v2 endpoints per contract; `typecheck:worker` + `wrangler deploy --dry-run` pass |
| 3 | Mobile readiness review | ghestam-mobile | `docs/reviews/mobile-api-review.md` | Written review with BLOCKER / RECOMMENDED-NOW / DEFER classification |
| 4 | Web / Mini App / PWA foundation | ghestam-web | `index.html`, `src/web/**`, `public/**` | Dashboard, plans (installment/check/single/payment info), Quick Blur, PIN lock, Settings; all themes; `typecheck:web` + `npm run build` pass |
| 5 | Local verification & security audit | ghestam-qa | `tests/**`, `docs/reviews/qa-phase1-report.md` | `npm run typecheck`, `npm run build`, local D1 migrations `0001–0004` + seed, automated tests (Jalali math incl. leap years, route parity, plan v2 CRUD, PIN, Bearer), git audit (no secrets/backup tracked), `wrangler deploy --dry-run` clean |

### Phase 1 decisions
- **D1 (2026-12-21):** Hono pinned to `^4.13` (bundle was built on Hono 4) for maximum parity; Wrangler 4, Vite 8, Tailwind 4, TypeScript 7.
- **D2 (2026-12-21):** Bearer tokens reuse the existing `sessions` table (no schema change); revoke = delete session row.
- **D3 (2026-12-21):** PIN is a UI lock verified server-side; it never replaces API authentication. Hash = PBKDF2-SHA256, 100k iterations, 16-byte per-user salt.
- **D4 (2026-12-21):** API error envelope is `{ error, code }` — existing Persian `error` preserved, stable English `code` added.
- **D5 (2026-12-21):** Offline/sync metadata deferred; mobile Phase 1 review may request additive fields for later phases.
- **D6 (2026-12-21):** `migrations/0004_v2_upgrades.sql` approved as additive; original typo `warngler.toml` replaced by `wrangler.toml`.
- **D7 (2026-12-23):** `migrations/0004_v2_upgrades.sql` frozen (hardened with `share_ratio` range CHECK `0..1` and unique partial index `(plan_id, member_user_id)`) and ready for future remote apply; not yet applied to production.
- **D8 (2026-12-23):** Phase 3 overdue reminders use sentinel `days_before = -1` in `reminders_sent` intentionally: each installment receives a single overdue notice (once per installment), not daily spam.

### Out of scope for Phase 1 (later phases)
- Production deploy / remote D1 migration (requires user approval).
- plan_shares REST endpoints, receipt upload UI, Workers AI voice/SMS quick-parse, `/pay`, overdue reminders automation, affordable-installment simulator, debt-free countdown, true offline Service Worker PWA, Android app implementation.

### Phase 1 outcome (2026-12-22)
- Worker + web/Mini App implementation completed by `ghestam-owner` directly after `ghestam-backend` / `ghestam-web` teammate runs failed with provider errors; local D1 migrations `0001–0004` verified on fresh isolated state.
- Independent QA audit (`docs/reviews/qa-phase1-report.md`): initial **PASS WITH FINDINGS** (0 Blocker/High, 1 Medium, 6 Low). All findings QA-01..QA-07 fixed by owner in `src/worker/index.ts`, optional ICS CR/CRLF hardening fixed in `src/worker/ics.ts`, contract updated (`docs/API_CONTRACT.md` change log 2026-12-22).
- QA re-audit: **PASS** — all QA-01..QA-07 **FIXED/VERIFIED**, 0 open findings; regression tests added (69 tests total).
- Final local gates (re-run by owner): `npm run typecheck` pass, `npm run build` pass, `npm test` pass (6 files / 69 tests), `npm run deploy:dry-run` pass, default local migrations no-op (`No migrations to apply!`).
- Phase 1 frozen and committed locally; `index.js` legacy bundle removed (preserved in Git history), Worker fallback HTML switched to a system font stack, and `migrations/0004_v2_upgrades.sql` frozen with `share_ratio` CHECK + unique `(plan_id, member_user_id)` partial index after clean re-validation of migrations `0001–0004` on fresh local D1 state.
- Not performed (needs explicit user approval): remote `wrangler deploy`, remote D1 migration `0004`, live Telegram/e2e/production verification.
