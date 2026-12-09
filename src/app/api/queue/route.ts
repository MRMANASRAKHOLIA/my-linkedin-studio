import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { processDuePosts, logPublish } from "@/lib/queue";
import { getLinkedInConnection, publishToLinkedIn } from "@/lib/linkedin";
import { logEvent } from "@/lib/monitoring";

/** Final post body: scheduled body first, draft fallback, hashtags appended. */
function composeBody(row: any): string {
  const draft = row?.post_drafts;
  const hashtags: string[] = Array.isArray(draft?.hashtags) ? draft.hashtags : [];
  const normalizedTags = hashtags
    .map((t) => String(t || "").trim())
    .filter(Boolean)
    .map((t) => (t.startsWith("#") ? t : `#${t}`));
  let body = row?.body || draft?.body || "";
  if (normalizedTags.length && !body.includes(normalizedTags[0])) {
    body = `${body.trimEnd()}\n\n${normalizedTags.join(" ")}`;
  }
  return body;
}

/** Alt text for the cover image: the draft title, else the post's first line. */
function imageAltText(draft: any, fallbackText: string): string {
  const firstLine =
    String(fallbackText || "")
      .split("\n")
      .find((l) => l.trim()) || "";
  return String(draft?.title || firstLine || "Post cover image")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

/**
 * Shared bookkeeping after a post goes out: Published Posts log + draft
 * status sync, so analytics/overview/published all reflect it.
 *
 * Idempotent: a draft is published exactly once. Re-clicking "Mark
 * published" (or a cron + manual race) must not create a second row —
 * the DB also enforces this with a unique index, but we check first so
 * the happy path never relies on catching a constraint error.
 */
async function recordPublished(
  supabase: any,
  userId: string,
  row: any,
  linkedin: { postId?: string; url?: string } | null
) {
  const draft = row.post_drafts;
  const body = composeBody(row);

  if (row.post_draft_id) {
    const { data: existing } = await supabase
      .from("published_posts")
      .select("id")
      .eq("user_id", userId)
      .eq("post_draft_id", row.post_draft_id)
      .limit(1);
    if (existing && existing.length > 0) {
      // Already logged — just make sure the draft status is in sync.
      if (row.post_draft_id) {
        await supabase
          .from("post_drafts")
          .update({
            status: "published",
            ...(linkedin?.postId ? { linkedin_post_id: linkedin.postId } : {}),
            ...(linkedin?.url ? { linkedin_url: linkedin.url } : {}),
          })
          .eq("id", row.post_draft_id)
          .eq("user_id", userId);
      }
      return;
    }
  }

  const { error: pubErr } = await supabase.from("published_posts").insert({
    user_id: userId,
    post_draft_id: row.post_draft_id,
    body,
    linkedin_post_id: linkedin?.postId || null,
    linkedin_url: linkedin?.url || null,
    pillar_id: row.pillar_id || draft?.post_ideas?.pillar_id || null,
    approach: draft?.post_ideas?.approach || null,
    published_at: new Date().toISOString(),
    status: "published",
  });
  if (pubErr) {
    await logEvent({
      category: "db",
      event: "queue.published_posts_insert_failed",
      route: "/api/queue",
      userId: row.user_id,
      detail: pubErr.message,
    });
  }

  if (row.post_draft_id) {
    await supabase
      .from("post_drafts")
      .update({
        status: "published",
        ...(linkedin?.postId ? { linkedin_post_id: linkedin.postId } : {}),
        ...(linkedin?.url ? { linkedin_url: linkedin.url } : {}),
      })
      .eq("id", row.post_draft_id)
      .eq("user_id", userId);
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (action === "list") {
    const { data, error } = await supabase
      .from("scheduled_posts")
      .select("*, post_drafts ( body, hashtags )")
      .eq("user_id", user.id)
      .order("publish_at", { ascending: true });

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    const items = (data || []).map((row: any) => ({
      id: row.id,
      post_draft_id: row.post_draft_id,
      publish_at: row.publish_at,
      status: row.status,
      body: row.body || row.post_drafts?.body || null,
      provider: row.provider || "manual",
      retry_count: row.retry_count || 0,
      last_error: row.last_error || null,
      provider_url: row.provider_url || null,
    }));
    return NextResponse.json({ items });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  // The queue UI sends `action` inside the JSON body; accept it from either
  // place (query param works too for manual/cron calls).
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const action = searchParams.get("action") || body?.action;

  if (action === "retry") {
    const id = body?.id;
    await supabase
      .from("scheduled_posts")
      .update({ status: "scheduled", retry_count: 0, last_error: null })
      .eq("id", id)
      .eq("user_id", user.id);
    return NextResponse.json({ ok: true });
  }

  if (action === "cancel") {
    const id = body?.id;
    await supabase
      .from("scheduled_posts")
      .update({ status: "cancelled" })
      .eq("id", id)
      .eq("user_id", user.id);
    return NextResponse.json({ ok: true });
  }

  // Publish immediately through the official LinkedIn API (the queue's
  // "Publish now" button). The daily cron does the same for due posts.
  if (action === "publishNow") {
    const id = body?.id;
    const { data: row } = await supabase
      .from("scheduled_posts")
      .select("*, post_drafts ( body, hashtags, title, image_url, post_ideas ( approach, pillar_id ) )")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();
    if (!row) return NextResponse.json({ error: "Queue item not found" }, { status: 404 });
    if (row.status !== "scheduled") {
      return NextResponse.json(
        { error: `This post is ${row.status} — only scheduled posts can be published now.` },
        { status: 400 }
      );
    }

    // Atomic claim: the background publisher (every 15 min + on dashboard
    // open) claims due rows the same way. Without this, a user clicking
    // "Publish now" at the same moment a worker picks the row up would
    // send the post to LinkedIn twice.
    const { data: claimed } = await supabase
      .from("scheduled_posts")
      .update({ status: "publishing" })
      .eq("id", id)
      .eq("user_id", user.id)
      .eq("status", "scheduled")
      .select("id")
      .maybeSingle();
    if (!claimed) {
      return NextResponse.json(
        { error: "This post was just picked up by the publisher — refresh in a moment." },
        { status: 409 }
      );
    }

    const conn = await getLinkedInConnection(user.id);
    if (!conn.connected) {
      // Release the claim so the post stays queued, not stuck in "publishing".
      await supabase
        .from("scheduled_posts")
        .update({ status: "scheduled" })
        .eq("id", id)
        .eq("user_id", user.id)
        .eq("status", "publishing");
      return NextResponse.json({ error: conn.error }, { status: 409 });
    }

    const text = composeBody(row);
    const draftRow = row.post_drafts;
    let result;
    try {
      result = await publishToLinkedIn(
        conn.token!,
        `urn:li:person:${conn.accountId}`,
        text,
        draftRow?.image_url
          ? { url: draftRow.image_url, altText: imageAltText(draftRow, text) }
          : null
      );
    } catch (e: any) {
      // Network throw — release the claim instead of leaving the row
      // stuck in "publishing" until the stale-reclaim window (5 min).
      await supabase
        .from("scheduled_posts")
        .update({ status: "scheduled", last_error: e?.message || "Network error" })
        .eq("id", id)
        .eq("user_id", user.id)
        .eq("status", "publishing");
      return NextResponse.json({ error: e?.message || "Network error" }, { status: 502 });
    }

    if (result.success) {
      await recordPublished(supabase, user.id, row, {
        postId: result.postId,
        url: result.url,
      });
      await supabase
        .from("scheduled_posts")
        .update({
          status: "published",
          provider: "linkedin",
          provider_post_id: result.postId,
          provider_url: result.url,
          last_error: null,
        })
        .eq("id", id)
        .eq("user_id", user.id);
      await logPublish(user.id, id, "publish", "success", "linkedin", {
        postId: result.postId,
        url: result.url,
      }, null);
      return NextResponse.json({ ok: true, url: result.url || null });
    }

    const retries = (row.retry_count || 0) + 1;
    const nextStatus = retries >= (row.max_retries || 3) ? "failed" : "scheduled";
    await supabase
      .from("scheduled_posts")
      .update({
        status: nextStatus,
        retry_count: retries,
        last_error: result.error || "Publish failed",
      })
      .eq("id", id)
      .eq("user_id", user.id);
    await logPublish(user.id, id, "publish", "failure", "linkedin", null, result.error || "Publish failed");
    return NextResponse.json({ error: result.error || "Publish failed" }, { status: 502 });
  }

  // Manual publishing: user posted on LinkedIn themselves and confirms here.
  if (action === "markPublished") {
    const id = body?.id;
    const { data: row } = await supabase
      .from("scheduled_posts")
      .update({ status: "published", last_error: null })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*, post_drafts ( body, hashtags, post_ideas ( approach, pillar_id ) )")
      .single();

    if (row) {
      await recordPublished(supabase, user.id, row, null);
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "process") {
    // Manual trigger for due posts (cron normally does this)
    const result = await processDuePosts();
    return NextResponse.json(result);
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
