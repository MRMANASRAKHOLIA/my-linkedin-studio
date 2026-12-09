-- =====================================================================
-- 007 — Atomic publish claim (prevents double-posting)
--
-- Due posts were published before their status was updated, so two
-- concurrent workers (the daily cron + opportunistic processing on app
-- open) could pick up the same row and post it to LinkedIn twice.
-- A 'publishing' state lets each worker claim a row atomically with a
-- conditional UPDATE (only succeeds while the row is still claimable).
-- Rows stuck in 'publishing' (worker crashed mid-publish) are re-claimed
-- after 5 minutes by the same conditional update.
-- =====================================================================

alter table scheduled_posts drop constraint scheduled_posts_status_check;
alter table scheduled_posts add constraint scheduled_posts_status_check
  check (status in ('scheduled', 'publishing', 'published', 'failed', 'cancelled'));

comment on column scheduled_posts.status is =
  'scheduled | publishing (atomic claim, transient) | published | failed | cancelled';
