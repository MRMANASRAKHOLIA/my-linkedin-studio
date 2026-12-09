# Phase 9 — Live Production Verification

_Verified 2026-12-08 against https://my-linkedin-studio.vercel.app
(deployment `nnp9chlfo`, current alias at time of check)_

## 1. Availability & routes (live `curl`)

| Route | Status | Meaning |
|---|---|---|
| `/` | 200 | landing OK |
| `/auth/login` | 200 | OK |
| `/auth/signup` | 200 | OK |
| `/robots.txt`, `/sitemap.xml` | 200 | OK |
| `/dashboard` (unauthenticated) | **307** | correct auth-gate redirect (asserted by tests) |

## 2. API gates (live, no credentials)

| Endpoint | Status |
|---|---|
| `/api/queue?action=list` | 401 |
| `/api/cron/publish` (no secret) | 401 + `cron.unauthorized` event logged |
| `/api/admin/health` | 401 (was 404 pre-Phase-1) |
| `/api/integrations/linkedin?action=status` | 401 |

## 3. Security headers

**5/5 present**: Strict-Transport-Security, X-Frame-Options,
X-Content-Type-Options, Referrer-Policy, Permissions-Policy.

## 4. Monitoring evidence (real events in `app_events`, 30-day retention)

| Event | Count | Proves |
|---|---|---|
| `cron.publish.ok` | **46** | cron ran at exact 15-min cadence with telemetry, 0 failures |
| `linkedin.oauth.state_mismatch` | 5 | invalid OAuth hits captured (throttled, not row-per-hit) |
| `rate_limit.blocked` | 5 | abuse attempts throttled + logged |
| `cron.unauthorized` | 3 | secret-less cron calls rejected **and** recorded |

DB size 14 MB · WAL archived **376 / 0 failed** · app_events prune runs inside
successful crons.

## 5. Admin lifecycle (4 deploys, fully verified)

1. `ADMIN_EMAILS` unset → **401/403 fail-closed** (monitoring.spec, live).
2. Owner + temporary test email set → deploy → test account saw **System
   Health** nav + dashboard rendered real payload + API **200** (no secrets /
   no emails in body) — temporary spec, then deleted.
3. Allowlist shrunk to owner-only → deploy `atbz9uaek` → same account
   **lost the nav link and got 403** (one re-run needed for alias propagation).
4. Final state: owner-only secret in Vercel; monitoring.spec 403 test green.

## 6. Regression suite (post final deploy)

- `monitoring.spec + api-auth.spec` → **35/35 passed**.
- Full 55-test suite: 53 passed in-run; 2 failures reproduced as
  environmental — `ERR_HTTP2_PING_FAILED` (passed on re-run) and signup
  rate-budget exhaustion from the suite itself (passed after clearing
  `signup:%` key; the limiter was working as designed) → **effective 55/55**.
- Static gates: `tsc --noEmit` clean, `eslint --quiet` 0 errors,
  `next build` 29/29 pages.

## 7. Load test (isolated — local `next start` of the production build, never prod)

1,260 requests across `/`, `/auth/login`, `/dashboard` (real Supabase auth
round-trip), `/api/admin/health`:

| Concurrency | Errors | Worst p95 |
|---|---|---|
| 10 | 0 | 114 ms |
| 25 | 0 | 228 ms (login static) |
| 50 | 0 | 154 ms (auth paths) |

Static pages: p50 8–16 ms. Auth paths (per-request Supabase `getUser`):
p50 42–56 ms. All correct status codes, zero failures.

## 8. Backup drill (Phase 2 completion, same day)

Back-to-back `pg_dump` → restore into isolated `restore_drill_20261207` →
**all 16 public tables byte-identical counts + `auth.users` identical + RLS
16/16 intact**; only 3 errors, all on Supabase-managed internals
(`vault.secrets`, realtime `SET` clause) — zero application-data errors.
Timed: dump 51 s + restore 93 s + validate 1 s ≈ **2.5 min RTO**.
Retained: `backups/my-linkedin-studio/backup-20261208-101604.dump`.

## 9. Honest non-verifications

- Live LinkedIn publish / connected-account UI: **not exercised** (test
  policy: no writes to the real account from automation).
- LinkedIn analytics: **locked** pending scope approval — zeros are honest.
- Exact Vercel/Supabase billing figures: no CLI usage API — dashboard-only.
