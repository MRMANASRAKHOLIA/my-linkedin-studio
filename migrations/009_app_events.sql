-- =====================================================================
-- 009 — Application events (monitoring & observability)
--
-- One small table powers the admin health dashboard: API failures,
-- cron history, LinkedIn/Gemini errors, rate-limit blocks and stuck
-- publishing jobs. Written only by the service-role client from
-- server-side logEvent(); read only by the admin health endpoint.
--
-- Design notes:
-- * No FK to auth.users — retention pruning (30 days) must never be
--   blocked by user rows, and events about deleted users stay useful.
-- * RLS enabled with NO policies: anon/authenticated fail closed.
-- * Low write volume: only failures, cron runs and publish outcomes
--   are recorded — routine successful requests are never logged here.
-- =====================================================================

create table if not exists app_events (
  id          bigint generated always as identity primary key,
  ts          timestamptz not null default now(),
  level       text not null check (level in ('info', 'warn', 'error')),
  category    text not null check (category in
    ('api', 'cron', 'auth', 'db', 'linkedin', 'gemini', 'rate_limit', 'system')),
  event       text not null,                 -- machine name: "cron.publish.ok"
  user_id     uuid,                          -- optional actor (no FK)
  route       text,                          -- request path when relevant
  status      integer,                       -- HTTP status when relevant
  duration_ms integer,                       -- operation duration when known
  detail      text                           -- sanitized message (no secrets)
);

alter table app_events enable row level security;

create index if not exists idx_app_events_ts on app_events (ts desc);
create index if not exists idx_app_events_cat_ts on app_events (category, ts desc);
create index if not exists idx_app_events_event_ts on app_events (event, ts desc);

-- Recurring-failure detection: "same event ≥3 times in the last hour"
-- is computed from (event, ts); both indexes above cover it.
-- Health queries filter by ts first (idx_app_events_ts).
