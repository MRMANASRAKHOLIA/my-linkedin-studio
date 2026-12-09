# Phase 8 — Security Review of the Monitoring/Admin Changes

_Reviewed 2026-12-08 · Scope: everything added in Phases 1–3 (`monitoring.ts`,
`retry.ts`, `/api/admin/health`, `/dashboard/admin`, `app_events`, allowlist
plumbing) · Method: code review + automated tests + bundle scans_

## 1. Findings — all PASS unless stated

| # | Check | Method | Result |
|---|---|---|---|
| 1 | **Secrets in client bundle** | `grep -rEo 'service_role\|WPL_AP1…\|AIza…' .next/static` after fresh build | **0 matches** ✅ |
| 2 | **Owner email in client bundle** | `grep -rl 'gmail.com' .next/static` | **0 files** ✅ |
| 3 | **Health payload contains no secrets/emails/JWTs** | `monitoring.spec` asserts payload has no JWT pattern, no `AIza…`, no email regex; runs live against prod | ✅ passing |
| 4 | **`app_events` locked down** | RLS enabled; anon read attempt from unauthenticated client | **blocked** (test asserts) ✅ |
| 5 | **Admin allowlist fail-closed** | `ADMIN_EMAILS` unset → nobody is admin; env is a Vercel **Secret** (hidden in CLI/dashboard) | ✅ verified: full lifecycle 401 → 403 → 200 → **revoked 403** across 4 deploys |
| 6 | **Admin check is server-side only** | `isAdmin` computed in the dashboard layout from the session email; sidebar link hidden for non-admins (UI is cosmetic — the **API** is the enforcement, proven by 403 test) | ✅ |
| 7 | **Event flooding / DoS via log path** | Attacker-triggerable events (bogus OAuth state, cron without secret, rate-limit blocks, Gemini exhaustion) go through `logEventThrottled` (min-interval per key); only server-initiated events write per-occurrence | ✅ design + 5 state-mismatch events coalesced, not 1 row per hit |
| 8 | **Sanitization of logged details** | `sanitize()` redacts JWT/Bearer tokens, `AIza…` keys, `WPL_AP1…`, `sk-…`/key query params, and email addresses before any row/log line | ✅ unit-tested in `monitoring.spec` |
| 9 | **No PII in health response** | Response exposes aggregates only: service booleans, queue counts, cron history timestamps, event counts | ✅ test asserts no email regex in body |
| 10 | **Retry storm safety** | `withRetry`: ≤4 attempts cap, full-jitter backoff, non-retryable 4xx fail-fast, stats reads never retry 429 (quota) | ✅ unit tests ×3 |
| 11 | **Security headers** | Live `curl -I` on prod | **5/5 present** (HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy) ✅ |
| 12 | **API auth gates** | Live probes: queue/cron/admin/linkedin-status without credentials | all **401** ✅ |
| 13 | **DB grants on `app_events`** | `information_schema` shows default Supabase grants (anon/authenticated INSERT/SELECT…) — **RLS is the enforcement layer**, and anon reads are test-proven blocked | ✅ acceptable; noted for #14 |
| 14 | **Minor: default grants could be tightened** | `REVOKE ALL ON app_events FROM anon, authenticated;` would be defense-in-depth (service-role is used for all writes anyway) | ⚠️ **Low-risk improvement** — not applied yet because the RLS test already proves isolation and the change touches prod grants (needs authorization) |

## 2. Deliberate non-changes

- **No transport retry on publish POSTs** — duplicate-post risk outweighs
  transient-failure benefit; queue DB claim owns retries (`retry.ts` header).
- **No changes to LinkedIn OAuth flow** — state cookie + timing-safe compare
  already correct; test-proven (bogus state never exchanges the code).
- **No secret material in `app_events.detail`** — `sanitize()` runs before
  every insert; health route additionally only selects non-sensitive columns.

## 3. Residual risks (documented, accepted for free tier)

1. Vercel Hobby log retention = 30 min → mitigated by `app_events` (30 days).
2. Single admin (owner email) → compromise of that mailbox = admin access;
   acceptable at current scale, revisit with 2FA-on-mailbox assurance.
3. `REVOKE` hardening (#14) pending owner authorization.
