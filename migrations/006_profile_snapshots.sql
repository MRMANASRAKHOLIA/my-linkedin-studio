-- =====================================================================
-- 006 — Profile snapshots (manual lifetime tracker)
--
-- LinkedIn restricts r_member_postAnalytics / r_member_profileAnalytics
-- to apps approved for the Community Management API, so automated
-- account analytics can stay unavailable for a long time. This table
-- lets the member log their own dashboard numbers (lifetime followers,
-- 30-day profile views, 7-day search appearances) so the studio still
-- maintains an honest lifetime trend. Every value is entered by the
-- member from their own LinkedIn dashboard — never invented.
-- =====================================================================

create table profile_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  followers int not null check (followers >= 0),
  profile_views int check (profile_views is null or profile_views >= 0),
  search_appearances int check (search_appearances is null or search_appearances >= 0),
  captured_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index profile_snapshots_user_captured_idx
  on profile_snapshots (user_id, captured_at desc);

alter table profile_snapshots enable row level security;

create policy profile_snapshots_own on profile_snapshots for all using (auth.uid() = user_id);

comment on table profile_snapshots is
  'Manual snapshots of the member''s own LinkedIn dashboard numbers — lifetime profile tracking while API analytics permission is pending.';
