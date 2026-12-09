-- My LinkedIn Studio — Initial Supabase Schema
-- Note: gen_random_uuid() is built into PostgreSQL 13+ (Supabase ships 15+),
-- so no extension needs to be created here.

-- ------------------------------------------------------------------
-- profiles (extends auth.users)
-- ------------------------------------------------------------------
create table profiles (
  id uuid references auth.users on delete cascade primary key,
  full_name text,
  email text,
  avatar_url text,
  role text default 'user' check (role in ('user', 'admin')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ------------------------------------------------------------------
-- brand_profiles
-- ------------------------------------------------------------------
create table brand_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null unique,
  positioning text,
  education text,
  current_stage text,
  location text,
  technical_interests text[] default '{}',
  career_interests text[] default '{}',
  leadership_experiences text[] default '{}',
  writing_tone text,
  preferred_vocabulary text[] default '{}',
  topics_like text[] default '{}',
  topics_dislike text[] default '{}',
  experiences_projects jsonb default '[]',
  technical_skill_level text,
  professional_goals text[] default '{}',
  content_pillars jsonb default '[]',
  writing_examples jsonb default '[]',
  profile_fit_version int default 1,
  updated_at timestamptz default now(),
  created_at timestamptz default now()
);

-- ------------------------------------------------------------------
-- content_pillars
-- ------------------------------------------------------------------
create table content_pillars (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  name text not null,
  description text,
  weight int not null default 0 check (weight >= 0 and weight <= 100),
  subtopics text[] default '{}',
  is_active boolean default true,
  sort_order int default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ------------------------------------------------------------------
-- source_references
-- ------------------------------------------------------------------
create table source_references (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  url text not null,
  title text,
  publisher text,
  published_at timestamptz,
  fetched_at timestamptz default now(),
  content_hash text,
  type text default 'news',
  raw_content text,
  credibility_score int default 50 check (credibility_score >= 0 and credibility_score <= 100),
  created_at timestamptz default now()
);

-- ------------------------------------------------------------------
-- research_topics
-- ------------------------------------------------------------------
create table research_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  source_reference_id uuid references source_references(id),
  title text not null,
  category text,
  summary text,
  why_trending text,
  why_relevant text,
  suggested_angle text,
  evidence jsonb default '{}',
  trend_score int default 0 check (trend_score >= 0 and trend_score <= 100),
  profile_relevance_score int default 0 check (profile_relevance_score >= 0 and profile_relevance_score <= 100),
  freshness_score int default 0 check (freshness_score >= 0 and freshness_score <= 100),
  composite_score int default 0 check (composite_score >= 0 and composite_score <= 100),
  claim_type text default 'reported_claim',
  is_rejected boolean default false,
  rejection_reason text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ------------------------------------------------------------------
-- post_ideas
-- ------------------------------------------------------------------
create table post_ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  research_topic_id uuid references research_topics(id),
  title text,
  approach text,
  pillar_id uuid references content_pillars(id),
  hook text,
  central_idea text,
  status text default 'candidate' check (status in ('candidate', 'selected', 'rejected')),
  profile_fit_score int default 0 check (profile_fit_score >= 0 and profile_fit_score <= 100),
  dedupe_key text,
  created_at timestamptz default now()
);

-- ------------------------------------------------------------------
-- post_drafts
-- ------------------------------------------------------------------
create table post_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  post_idea_id uuid references post_ideas(id),
  title text,
  body text not null,
  hashtags text[] default '{}',
  reasoning text,
  version int default 1,
  is_ai_generated boolean default true,
  is_edited_by_user boolean default false,
  status text default 'draft' check (status in ('draft','pending_approval','approved','rejected','scheduled','published')),
  approved_at timestamptz,
  approved_by uuid references auth.users,
  scheduled_for timestamptz,
  -- No FK here: published_posts is created after this table (circular ref).
  published_post_id uuid,
  linkedin_post_id text,
  linkedin_url text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ------------------------------------------------------------------
-- scheduled_posts
-- ------------------------------------------------------------------
create table scheduled_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  post_draft_id uuid references post_drafts(id),
  body text,
  pillar_id uuid references content_pillars(id),
  publish_at timestamptz not null,
  timezone text default 'Asia/Kolkata',
  status text default 'scheduled' check (status in ('scheduled','published','failed','cancelled')),
  retry_count int default 0,
  max_retries int default 3,
  last_error text,
  provider text default 'manual',
  provider_post_id text,
  provider_url text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ------------------------------------------------------------------
-- published_posts
-- ------------------------------------------------------------------
create table published_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  post_draft_id uuid references post_drafts(id),
  body text,
  linkedin_post_id text,
  linkedin_url text,
  status text default 'published',
  published_at timestamptz default now(),
  pillar_id uuid references content_pillars(id),
  approach text,
  created_at timestamptz default now()
);

-- ------------------------------------------------------------------
-- post_analytics
-- ------------------------------------------------------------------
create table post_analytics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  published_post_id uuid references published_posts(id),
  impressions int,
  reactions int,
  comments int,
  reposts int,
  engagement_rate numeric(5,4),
  follower_growth int,
  fetched_at timestamptz default now(),
  data_source text default 'manual',
  is_available boolean default false
);

-- ------------------------------------------------------------------
-- integrations
-- ------------------------------------------------------------------
create table integrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  provider text not null,
  provider_account_id text,
  access_token_encrypted text,
  refresh_token_encrypted text,
  token_expires_at timestamptz,
  scopes text[] default '{}',
  is_active boolean default true,
  connected_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ------------------------------------------------------------------
-- publishing_logs
-- ------------------------------------------------------------------
create table publishing_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null,
  scheduled_post_id uuid references scheduled_posts(id),
  action text,
  status text,
  provider text,
  provider_response jsonb default '{}',
  error_message text,
  created_at timestamptz default now()
);

-- ------------------------------------------------------------------
-- user_preferences
-- ------------------------------------------------------------------
create table user_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete cascade not null unique,
  publishing_frequency_per_week int default 3,
  publishing_days int[] default '{2,3,5}',
  publishing_time text default '09:00',
  timezone text default 'Asia/Kolkata',
  auto_mode boolean default false,
  max_posts_per_week int default 3,
  topic_exclusions text[] default '{}',
  restricted_subjects text[] default '{}',
  fact_check_required boolean default true,
  emergency_pause boolean default false,
  notify_on_publish boolean default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ------------------------------------------------------------------
-- Indexes
-- ------------------------------------------------------------------
create index idx_brand_profiles_user on brand_profiles(user_id);
create index idx_content_pillars_user on content_pillars(user_id);
create index idx_source_references_user on source_references(user_id);
create index idx_research_topics_user on research_topics(user_id);
create index idx_research_topics_composite on research_topics(user_id, composite_score desc);
create index idx_post_ideas_user on post_ideas(user_id);
-- Deterministic idea ids (hash of source topic title) survive re-computes.
create unique index idx_post_ideas_dedupe on post_ideas(user_id, dedupe_key);
-- Required for research_topics upsert onConflict: "user_id, title".
create unique index idx_research_topics_user_title on research_topics(user_id, title);
create index idx_post_drafts_user on post_drafts(user_id);
create index idx_post_drafts_status on post_drafts(user_id, status);
create index idx_scheduled_posts_user on scheduled_posts(user_id);
create index idx_scheduled_posts_status on scheduled_posts(user_id, status, publish_at);
create index idx_published_posts_user on published_posts(user_id);
create index idx_post_analytics_user on post_analytics(user_id);
create index idx_integrations_user on integrations(user_id);
create index idx_publishing_logs_user on publishing_logs(user_id);
create index idx_user_preferences_user on user_preferences(user_id);

-- ------------------------------------------------------------------
-- Row Level Security
-- ------------------------------------------------------------------
alter table profiles enable row level security;
alter table brand_profiles enable row level security;
alter table content_pillars enable row level security;
alter table source_references enable row level security;
alter table research_topics enable row level security;
alter table post_ideas enable row level security;
alter table post_drafts enable row level security;
alter table scheduled_posts enable row level security;
alter table published_posts enable row level security;
alter table post_analytics enable row level security;
alter table integrations enable row level security;
alter table publishing_logs enable row level security;
alter table user_preferences enable row level security;

-- Users can read/write their own rows only
create policy profiles_own on profiles for all using (auth.uid() = id);
create policy brand_profiles_own on brand_profiles for all using (auth.uid() = user_id);
create policy content_pillars_own on content_pillars for all using (auth.uid() = user_id);
create policy source_references_own on source_references for all using (auth.uid() = user_id);
create policy research_topics_own on research_topics for all using (auth.uid() = user_id);
create policy post_ideas_own on post_ideas for all using (auth.uid() = user_id);
create policy post_drafts_own on post_drafts for all using (auth.uid() = user_id);
create policy scheduled_posts_own on scheduled_posts for all using (auth.uid() = user_id);
create policy published_posts_own on published_posts for all using (auth.uid() = user_id);
create policy post_analytics_own on post_analytics for all using (auth.uid() = user_id);
create policy integrations_own on integrations for all using (auth.uid() = user_id);
create policy publishing_logs_own on publishing_logs for all using (auth.uid() = user_id);
create policy user_preferences_own on user_preferences for all using (auth.uid() = user_id);

-- Service role (server-side cron) bypasses RLS by default; keep as is.

-- ------------------------------------------------------------------
-- Triggers for updated_at
-- ------------------------------------------------------------------
create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

do $$
declare tbl text;
begin
  for tbl in
    select tablename from pg_tables
    where schemaname = 'public'
      and tablename not like 'pg_%'
      and tablename not like 'sql_%'
      and exists (
        select 1 from information_schema.columns
        where table_schema = 'public'
          and table_name = pg_tables.tablename
          and column_name = 'updated_at'
      )
  loop
    execute format($f$
      create trigger %I_updated_at before update on %I
      for each row execute function set_updated_at();
    $f$, tbl, tbl);
  end loop;
end $$;
