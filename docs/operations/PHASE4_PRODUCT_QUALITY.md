# Phase 4 — Product Quality: 10 Improvements, Prioritized

_Generated 2026-12-08 from measured evidence across Phases 1–9. Priority =
(user impact × risk reduction) ÷ effort. Nothing here is speculative — each
item cites the finding that justifies it._

| # | Improvement | Justifying finding | Impact | Effort | Risk if skipped | Priority |
|---|---|---|---|---|---|---|
| **1** | **Automated off-site backups** (weekly `pg_dump` → durable storage) | Restore drill passed (RTO ~2.5 min), but current RPO = "whenever someone remembered to dump" — no scheduled dump exists (`BACKUP_AND_RECOVERY.md` §5.1) | High (existential) | Low–Med (cron + storage target needs approval for scope) | Single laptop disk failure = data loss since last manual dump | **P0** |
| **2** | **Critical-alert notification** (dashboard-only today) | `app_events` captures failures, but nobody sees them without opening `/dashboard/admin` | High | Low (email via existing SMTP, or a free webhook — channel choice needs owner approval) | Failures sit unnoticed for days | **P0** |
| **3** | **LinkedIn analytics scopes** | Stats features locked at honest zeros (`PHASE3` §1.6–1.7) | High (unlocks flagship feature) | External (LinkedIn Community Management API approval) | Core value prop ("analytics") stays dark | **P1** (owner action) |
| **4** | **Token-expiry proactive warning** | No refresh tokens; token dies ~2027-02-03 → silent publish outage if unnoticed | Med | Low (banner at T-14d using existing `token_expires_at`) | Publishing breaks without warning | **P1** |
| **5** | **Test-suite signup budget isolation** | Suite exhausts the 10/hour IP signup limit → idor test fails on re-run (verified: `signup:<ip>` count 14) | Med (CI trust) | Low (clear `signup:%` in a global setup hook, or scoped test limit) | Flaky suite → real regressions get dismissed as flakes | **P1** |
| **6** | **Extend `app_events` coverage to remaining routes** | Research/drafts/analytics/queue/cron/OAuth instrumented; auth login/signup and images routes still only log to stdout | Med | Low (same `logEvent` pattern) | Blind spots in the 30-day event store | **P2** |
| **7** | **Admin endpoint rate limiting** | `/api/admin/health` relies on allowlist only; 60s UI polling is fine today, but a scrape loop from an allowlisted session is unthrottled | Low (allowlisted users only) | Low (reuse `rateLimit()` already in codebase) | Minor; fail-closed already protects the data | **P2** |
| **8** | **Preview (staging) environment discipline** | All testing has targeted production (safe methods only) because no staging exists | Med (safety margin) | Low (Vercel preview URLs exist; needs a separate Supabase branch or read-only replica — approval for scope) | Riskier future changes | **P2** |
| **9** | **Landing-page caching headers / ISR** | Load test p95 ≤154 ms locally, but every prod hit re-renders; static pages could be edge-cached | Low–Med (TTFB at scale) | Low | Slightly higher serverless cost per visit | **P3** |
| **10** | **External error tracking** (e.g. Sentry free tier) | Vercel Hobby logs retain only 30 min; `app_events` covers known paths, but uncaught render errors are invisible after 30 min | Med | Low integration, **external service → approval required** | Unseen client-side errors | **P3** (needs approval) |

## Sequencing recommendation

- **Now (no approval needed):** #4, #5, #6, #7, #9.
- **Needs owner decision/approval:** #1 (storage target), #2 (notification
  channel), #8 (staging infra), #10 (external service), #3 (LinkedIn
  application — owner must file it).

## Explicitly NOT recommended

- Paid tiers (Vercel Pro, Supabase Pro, Sentry team): free-tier limits
  (30-min logs, 100 AI calls logic, no automated backups) are **documented
  workarounds**, not blockers, until revenue justifies them.
- Rewriting the queue/cron system: measured evidence shows it is correct
  (46/46 on-cadence runs, race-free rate limiter, index-backed queries).
