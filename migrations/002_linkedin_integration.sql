-- =====================================================================
-- 002 — LinkedIn integration
-- =====================================================================

-- Profile snapshot so the Integrations page can show who is connected
-- without calling LinkedIn on every page load.
alter table integrations
  add column if not exists profile_name text,
  add column if not exists profile_picture_url text,
  add column if not exists profile_email text;

-- One row per (user, provider): the OAuth callback upserts on conflict
-- so reconnecting never creates duplicate integration rows.
create unique index if not exists idx_integrations_user_provider
  on integrations(user_id, provider);

-- One analytics snapshot per published post: the stats refresh upserts
-- on conflict, so concurrent refreshes can never double-count metrics.
create unique index if not exists idx_post_analytics_post
  on post_analytics(published_post_id);
