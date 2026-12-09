-- =====================================================================
-- 005 — LinkedIn account statistics cache
--
-- Overall account statistics (lifetime followers + all-time totals across
-- every post on the profile) come from LinkedIn's member analytics API,
-- which is rate-limited to ~100 calls/member/day on the free Development
-- tier. The last successful fetch is cached here so page loads serve
-- fresh-enough data without burning the quota; a manual refresh can force
-- a new fetch (throttled server-side).
-- =====================================================================

alter table integrations
  add column if not exists stats_cache jsonb,
  add column if not exists stats_fetched_at timestamptz;

comment on column integrations.stats_cache is
  'Last successful LinkedIn account-level statistics snapshot (lifetime followers + q=me post totals).';
comment on column integrations.stats_fetched_at is
  'When stats_cache was written; drives the 6-hour server-side refresh window.';
