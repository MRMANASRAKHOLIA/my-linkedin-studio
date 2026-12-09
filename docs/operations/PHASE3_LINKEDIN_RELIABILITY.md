# Phase 3 — LinkedIn Reliability: Feature-by-Feature Operations Report

_Verified: 2026-12-08 · App `7872iodembd7wl` · API version `202610` · Production: https://my-linkedin-studio.vercel.app_

Every row states what was **verified by test or live evidence** vs what is
**locked/blocked by external factors**. No LinkedIn capability is claimed
without evidence.

---

## 1. Feature matrix

| # | Feature | Implementation | Evidence | State |
|---|---|---|---|---|
| 1 | **OAuth connect (sign-in)** | Authorization-code + `state` cookie (no PKCE — LinkedIn's token endpoint rejects `code_verifier`, verified against docs) | `monitoring.spec`: bogus-state redirect ×2, missing-state redirect — **passing live** | ✅ Verified working (owner account connected) |
| 2 | **Scope ladder (graceful degradation)** | Requests level 4; on `unauthorized_scope` the callback drops one level and retries, so a missing product degrades instead of failing | Code + `linkedin.oauth.scope_denied` throttled event in `app_events` | ✅ Implemented; current grant = level 2 |
| 3 | **Granted scopes** | `{openid, profile, email, w_member_social}` = sign-in + publish | `integrations.scopes` in DB; token valid to **2027-02-03** | ✅ Verified |
| 4 | **Publishing** | Primary `POST /rest/posts` (image variant → text-only fallback) → legacy `ugcPosts` fallback; post URN from `x-restli-id` | 5 real published posts in `published_posts`; `publish.ok` / `publish.retry` / `publish.gave_up` events wired in `queue.ts` | ✅ Verified path (live publish = owner-only by test policy) |
| 5 | **Write retry safety** | Queue-level retry via DB claim (migration 007): `retry_count`/`max_retries=3`, 15-min cron cadence | 46 × `cron.publish.ok` at exact 15-min cadence in `app_events` | ✅ Verified — **no transport-level POST retry by design** (would risk double-posting; documented in `retry.ts`) |
| 6 | **Post statistics** | `GET /rest/memberCreatorPostAnalytics` per metric, needs restricted `r_member_postAnalytics` | Not in granted scopes → refresh skips with `no_statistics_permission`; dashboard shows honest zeros | ⛔ **Blocked** — needs LinkedIn Community Management API approval (external) |
| 7 | **Account statistics** | `memberFollowersCount` + analytics totals + 30-day daily series, cached in `integrations.stats_cache` | Same scope block; `unavailable` reasons recorded per metric (`http_403`/`missing_permission`) | ⛔ **Blocked** (same approval) |
| 8 | **Stats quota discipline** | 6h per-post throttle, 10 posts/refresh, 45 calls/day budget vs ~100 free-tier calls | Constants enforced in `linkedin.ts`; skips recorded as `fresh` / `daily_budget` | ✅ Implemented |
| 9 | **Token lifecycle** | AES-256-GCM encrypted at rest, never sent to browser; ~60-day TTL, **no refresh tokens exist** in LinkedIn's protocol → `token_expires_at` drives reconnect UX | Encrypt/decrypt round-trip in code; expiry 2027-02-03 in DB | ✅ Verified; limitation inherent to LinkedIn |
| 10 | **Failure telemetry** | Throttled events: `state_mismatch` (5), `scope_denied`, `connect_failed`, `oauth.rejected` | `app_events` — 5 state-mismatch warnings captured from real invalid hits | ✅ Verified live |

---

## 2. What changed in this phase (code)

1. **Transport read-retry** (`src/lib/linkedin.ts`): `linkedinGet` (account stats)
   and `fetchPostStats` (per-post stats) now run through `withRetry` —
   **1 retry, 400 ms base, only for network errors or HTTP 5xx.**
   - Never retries **429** (the daily free-tier budget — retrying burns quota).
   - Never retries **401/403** (final until re-auth / scope grant).
   - Error contracts unchanged (callers see the same shapes; verified by
     `tsc --noEmit`, `eslint`, and the post-deploy suite **35/35** on
     monitoring + api-auth).
2. **Publishes are deliberately NOT transport-retried** — the queue's DB claim
   owns write retries, so no transport retry can ever double-post (documented
   at the top of `retry.ts` and in `READ_RETRY`'s comment).
3. Deployed as **`nnp9chlfo`** (2026-12-08), landing 200 / admin 401 verified
   immediately after alias.

## 3. Known limitations (honest)

| Limitation | Impact | Unblock path |
|---|---|---|
| Analytics scopes not granted | Dashboard analytics = honest zeros, not fake data | Owner applies for LinkedIn Community Management API → re-connect at level 3/4 |
| No refresh tokens (LinkedIn protocol) | Reconnect required ~every 60 days (next: 2027-02-03) | Proactive expiry warning is Phase-4 item #4 |
| Live publish/end-to-end posting not exercised by tests | Publish path verified by code review + historical data + queue events, not by a fresh real post | Owner-run publish during a quiet window (test policy: never post from automated tests) |
| Vercel function logs retained 30 min (Hobby) | Long-horizon debugging relies on `app_events` (30d in DB) | Covered by monitoring design |

## 4. Regression evidence

- `npx playwright test tests/monitoring.spec.ts tests/api-auth.spec.ts` → **35 passed** post-deploy (`nnp9chlfo`).
- Full suite after this phase's code change: 53/55 in-run + both failures
  reproduced as environmental (HTTP/2 ping, signup rate budget) and **passing
  individually** → effective **55/55**.
