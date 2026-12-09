-- =====================================================================
-- 004 — AI cover images for drafts
--
-- Each draft can carry one AI-generated cover image (Gemini free tier,
-- built from the post's own content). The image is stored in a public
-- Supabase Storage bucket; the server uploads with the service role and
-- the browser reads it back through the public URL. At publish time the
-- queue passes the URL to LinkedIn's Images API so the image goes out
-- with the post.
-- =====================================================================

-- Where the generated image lives (public storage URL, may include a
-- cache-busting ?v= query). image_prompt keeps what the model was asked
-- for, so "Regenerate" is explainable later.
alter table post_drafts
  add column if not exists image_url text,
  add column if not exists image_prompt text;

-- Public bucket: reads work without auth (post images are meant to be
-- public — they get published to LinkedIn anyway); writes only happen
-- server-side with the service role, which bypasses RLS.
insert into storage.buckets (id, name, public)
values ('post-images', 'post-images', true)
on conflict (id) do nothing;

-- Defense in depth: signed-in users can read objects in this bucket
-- directly through the storage API (service-role uploads bypass RLS).
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'post-images readable'
  ) then
    create policy "post-images readable"
      on storage.objects for select
      to authenticated
      using (bucket_id = 'post-images');
  end if;
end $$;
