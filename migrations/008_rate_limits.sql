-- =====================================================================
-- 008 — Rate limiting (fixed-window counters, server-side only)
--
-- The custom signup route calls the Admin API (bypassing GoTrue's own
-- endpoint limits) and the AI endpoints call paid/external providers.
-- A fixed-window counter in Postgres gives cross-serverless-instance
-- accuracy with no extra infrastructure.
--
-- RLS is enabled with NO policies: anon/authenticated fail closed.
-- EXECUTE on the function is revoked from every client role — only the
-- service-role key (used by the API routes) can call it.
-- =====================================================================

create table if not exists rate_limits (
  key text primary key,
  count integer not null default 0,
  window_started_at timestamptz not null default now()
);

alter table rate_limits enable row level security;

-- Atomic fixed-window increment: first request in a window resets the
-- counter, otherwise it increments. Returns whether the caller is still
-- within the limit and how many seconds until the window rolls over.
create or replace function bump_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns table (allowed boolean, retry_after_seconds integer)
language sql
as $$
  with updated as (
    insert into rate_limits as rl (key, count, window_started_at)
    values (p_key, 1, now())
    on conflict (key) do update set
      count = case
        when rl.window_started_at < now() - make_interval(secs => p_window_seconds)
        then 1 else rl.count + 1 end,
      window_started_at = case
        when rl.window_started_at < now() - make_interval(secs => p_window_seconds)
        then now() else rl.window_started_at end
    returning rl.count, rl.window_started_at
  )
  select
    count <= p_limit as allowed,
    greatest(0, ceil(extract(epoch from (
      window_started_at + make_interval(secs => p_window_seconds) - now()
    ))))::integer as retry_after_seconds
  from updated;
$$;

revoke execute on function bump_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function bump_rate_limit(text, integer, integer) to service_role;
