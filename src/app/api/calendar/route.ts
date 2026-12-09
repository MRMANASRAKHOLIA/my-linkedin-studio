import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getLinkedInConnection } from "@/lib/linkedin";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (action === "list") {
    const [{ data, error }, { data: pillars }] = await Promise.all([
      supabase
        .from("scheduled_posts")
        .select("*, post_drafts ( body, hashtags, post_ideas ( pillar_id ) ), content_pillars ( name )")
        .eq("user_id", user.id)
        .order("publish_at", { ascending: true }),
      supabase.from("content_pillars").select("id, name").eq("user_id", user.id),
    ]);

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    const pillarName = (id: string | null | undefined) =>
      id ? pillars?.find((p) => p.id === id)?.name || null : null;

    const posts = (data || []).map((row: any) => ({
      id: row.id,
      post_draft_id: row.post_draft_id,
      publish_at: row.publish_at,
      status: row.status,
      // Body lives on the scheduled row itself; fall back to the draft.
      body: row.body || row.post_drafts?.body || null,
      pillar:
        pillarName(row.pillar_id) ||
        pillarName(row.post_drafts?.post_ideas?.pillar_id) ||
        null,
    }));
    return NextResponse.json({ posts });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { draftId, publishAt, body: manualBody, pillar } = await req.json();
  if (!publishAt) return NextResponse.json({ error: "publishAt required" }, { status: 400 });

  let body: string | null = manualBody?.trim() || null;
  let pillarId: string | null = null;

  // Verify draft ownership when a draft is attached (draftId is optional —
  // posts can also be scheduled directly from the calendar) and pull the
  // full body + pillar from the draft instead of a truncated preview.
  if (draftId) {
    const { data: draft } = await supabase
      .from("post_drafts")
      .select("id, body, post_ideas ( pillar_id )")
      .eq("id", draftId)
      .eq("user_id", user.id)
      .single();
    if (!draft) return NextResponse.json({ error: "Draft not found" }, { status: 404 });
    body = body || draft.body || null;
    const ideaEmbed: any = Array.isArray((draft as any).post_ideas)
      ? (draft as any).post_ideas[0]
      : (draft as any).post_ideas;
    pillarId = ideaEmbed?.pillar_id || null;
  }

  // Resolve a pillar name (from the client) to its id when not inherited.
  if (!pillarId && pillar) {
    const { data: pillars } = await supabase
      .from("content_pillars")
      .select("id, name")
      .eq("user_id", user.id);
    pillarId =
      pillars?.find(
        (p) => p.name.trim().toLowerCase() === String(pillar).trim().toLowerCase()
      )?.id || null;
  }

  // Provider reflects how this post will actually go out: LinkedIn when
  // connected (cron auto-publish), manual otherwise.
  const conn = await getLinkedInConnection(user.id);

  const { data, error } = await supabase
    .from("scheduled_posts")
    .insert({
      user_id: user.id,
      post_draft_id: draftId ?? null,
      body,
      pillar_id: pillarId,
      publish_at: publishAt,
      status: "scheduled",
      provider: conn.connected ? "linkedin" : "manual",
    })
    .select();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // Keep the draft's own status/schedule in sync so the Writer library and
  // queue agree with the calendar.
  if (draftId) {
    await supabase
      .from("post_drafts")
      .update({ status: "scheduled", scheduled_for: publishAt })
      .eq("id", draftId)
      .eq("user_id", user.id);
  }

  return NextResponse.json({ ok: true, scheduledPost: data?.[0] });
}

/**
 * DELETE /api/calendar?id=… — unschedule a post for real.
 *
 * The calendar's trash button previously only filtered local state, so the
 * post reappeared on the next refresh while the UI claimed it was removed.
 */
export async function DELETE(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  let id = searchParams.get("id");
  if (!id) {
    try {
      const body = await req.json();
      id = body?.id || null;
    } catch {
      id = null;
    }
  }
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  // Ownership is enforced by the eq("user_id") filter — a foreign id
  // simply matches nothing.
  const { data: rows } = await supabase
    .from("scheduled_posts")
    .select("id, post_draft_id")
    .eq("id", id)
    .eq("user_id", user.id);

  if (!rows || rows.length === 0) {
    return NextResponse.json({ error: "Scheduled post not found" }, { status: 404 });
  }

  const { error } = await supabase
    .from("scheduled_posts")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // Release the draft so it isn't stuck in "scheduled" forever and can be
  // rescheduled from the Writer library.
  const draftId = rows[0].post_draft_id;
  if (draftId) {
    await supabase
      .from("post_drafts")
      .update({ status: "approved", scheduled_for: null })
      .eq("id", draftId)
      .eq("user_id", user.id)
      .eq("status", "scheduled");
  }

  return NextResponse.json({ ok: true });
}
