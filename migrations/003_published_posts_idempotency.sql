-- =====================================================================
-- 003 — published_posts idempotency
--
-- "Mark published" could be clicked repeatedly (and the button had no
-- in-flight state), inserting one published_posts row per click. This
-- migration removes the duplicates and makes recurrence impossible at
-- the database level.
-- =====================================================================

-- 1) Remove duplicates, keeping the EARLIEST row per (user, draft).
--    post_analytics / post_drafts never referenced the copies (verified
--    before running), so nothing cascades.
delete from published_posts p
using published_posts keep
where p.post_draft_id is not null
  and keep.post_draft_id = p.post_draft_id
  and keep.user_id = p.user_id
  and (keep.created_at < p.created_at
       or (keep.created_at = p.created_at and keep.id < p.id));

-- 2) One published record per draft, ever. A draft is published once —
--    a second insert now fails instead of silently duplicating.
create unique index if not exists idx_published_posts_user_draft
  on published_posts(user_id, post_draft_id)
  where post_draft_id is not null;
