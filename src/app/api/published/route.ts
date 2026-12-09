import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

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
      .from("published_posts")
      .select(
        "*, post_drafts ( body, hashtags ), content_pillars ( name ), post_analytics ( impressions, reactions, comments, reposts, engagement_rate, fetched_at, data_source, is_available )"
      )
      .eq("user_id", user.id)
      .order("published_at", { ascending: false });

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    const posts = (data || []).map((row: any) => {
      // post_analytics is one-to-one (unique index) but PostgREST embeds it
      // as an array — take the first (only) snapshot.
      const a = Array.isArray(row.post_analytics)
        ? row.post_analytics[0] || null
        : row.post_analytics || null;
      return {
        id: row.id,
        post_draft_id: row.post_draft_id,
        linkedin_post_id: row.linkedin_post_id,
        linkedin_url: row.linkedin_url,
        status: row.status,
        published_at: row.published_at,
        // Prefer the copy stored on the row; fall back to the draft.
        body: row.body || row.post_drafts?.body || null,
        hashtags: row.post_drafts?.hashtags || null,
        pillar: row.content_pillars?.name || null,
        approach: row.approach || null,
        analytics: a
          ? {
              impressions: a.impressions ?? 0,
              reactions: a.reactions ?? 0,
              comments: a.comments ?? 0,
              reposts: a.reposts ?? 0,
              engagementRate: Number(a.engagement_rate) || 0,
              fetchedAt: a.fetched_at || null,
              source: a.data_source || "manual",
              available: Boolean(a.is_available),
            }
          : null,
      };
    });
    return NextResponse.json({ posts });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
