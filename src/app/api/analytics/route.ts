import { NextResponse } from "next/server";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { aiProvider } from "@/lib/ai/provider";
import { isSupabaseConfigured } from "@/lib/demo/config";
import { refreshLinkedInStats, getLinkedInStatus, getLinkedInIntegration, refreshAccountStats, ACCOUNT_STATS_TTL_MS, type LinkedInAccountStats } from "@/lib/linkedin";
import { logEvent } from "@/lib/monitoring";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (action === "summary") {
    // Best-effort LinkedIn statistics refresh. Runs after the response so
    // the dashboard never waits on the LinkedIn API; the refresh is
    // throttled server-side and only writes numbers LinkedIn returned.
    after(async () => {
      try {
        await refreshLinkedInStats(user.id);
      } catch {
        /* analytics must never break the summary */
      }
    });

    const [postsRes, analyticsRes, pillarsRes] = await Promise.all([
      supabase.from("published_posts").select("*").eq("user_id", user.id),
      supabase.from("post_analytics").select("*").eq("user_id", user.id),
      supabase.from("content_pillars").select("*").eq("user_id", user.id),
    ]);

    const posts = postsRes.data || [];
    const analytics = analyticsRes.data || [];
    const pillars = pillarsRes.data || [];

    const totalImpressions = analytics.reduce((s, a) => s + (a.impressions || 0), 0);
    const totalReactions = analytics.reduce((s, a) => s + (a.reactions || 0), 0);
    const totalComments = analytics.reduce((s, a) => s + (a.comments || 0), 0);
    const totalReposts = analytics.reduce((s, a) => s + (a.reposts || 0), 0);
    const totalEngagement = totalReactions + totalComments + totalReposts;
    const engagementRate = totalImpressions > 0 ? ((totalEngagement / totalImpressions) * 100).toFixed(2) : "0.00";

    const byPillar = pillars.map((p) => {
      const count = posts.filter((x) => x.pillar_id === p.id).length;
      return { name: p.name, value: count };
    });
    // Posts without a resolvable pillar still count — the buckets must add
    // up to postsPublished or the dashboard looks broken.
    const uncategorised = posts.filter(
      (x) => !x.pillar_id || !pillars.some((p) => p.id === x.pillar_id)
    ).length;
    if (uncategorised > 0) byPillar.push({ name: "Uncategorised", value: uncategorised });

    const timeSeries = analytics
      .slice()
      .sort((a, b) => new Date(a.fetched_at).getTime() - new Date(b.fetched_at).getTime())
      .slice(-14)
      .map((a) => ({
        date: new Date(a.fetched_at).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        impressions: a.impressions || 0,
      }));

    const dataUnavailable = analytics.length === 0 || analytics.every((a) => !a.is_available);

    return NextResponse.json({
      metrics: {
        postsPublished: posts.filter((p) => p.status === "published").length,
        impressions: totalImpressions,
        reactions: totalReactions,
        comments: totalComments,
        reposts: totalReposts,
        engagementRate: parseFloat(engagementRate),
        followers: 0,
        byPillar,
        timeSeries,
        // Recommendations are generated on demand via POST ?action=recommend
        // so they are never hardcoded.
        recommendations: null,
      },
      dataUnavailable,
    });
  }

  if (action === "account") {
    // Overall account statistics: lifetime followers + all-time totals
    // across every post on the profile, straight from LinkedIn's official
    // member analytics endpoints. The snapshot is cached server-side
    // (free tier ≈100 calls/member/day); stale snapshots trigger a
    // background refresh, `?refresh=1` forces one (10-min cooldown).
    // Every metric carries its own availability — a missing LinkedIn
    // permission locks that number honestly instead of inventing zeros.
    const force = searchParams.get("refresh") === "1";
    const status = await getLinkedInStatus(user.id);

    // Studio-side numbers (Supabase) — always available, clearly labelled.
    const [postsRes, analyticsRes] = await Promise.all([
      supabase.from("published_posts").select("status").eq("user_id", user.id),
      supabase
        .from("post_analytics")
        .select("impressions, reactions, comments, reposts")
        .eq("user_id", user.id),
    ]);
    const posts = postsRes.data || [];
    const rows = analyticsRes.data || [];
    const sum = (k: string) => rows.reduce((s: number, a: any) => s + (a[k] || 0), 0);
    const impressions = sum("impressions");
    const reactions = sum("reactions");
    const comments = sum("comments");
    const reposts = sum("reposts");
    const engagement = reactions + comments + reposts;
    const studio = {
      postsPublished: posts.filter((p: any) => p.status === "published").length,
      impressions,
      reactions,
      comments,
      reposts,
      engagementRate:
        impressions > 0 ? Number(((engagement / impressions) * 100).toFixed(2)) : 0,
    };

    let row = await getLinkedInIntegration(user.id);
    let fetchedAt: string | null = row?.stats_fetched_at || null;
    let stale = !fetchedAt || Date.now() - new Date(fetchedAt).getTime() > ACCOUNT_STATS_TTL_MS;

    if (status.connected && !status.tokenExpired) {
      if (force) {
        const result = await refreshAccountStats(user.id, { force: true });
        if (result.refreshed) {
          row = await getLinkedInIntegration(user.id);
          fetchedAt = row?.stats_fetched_at || null;
          stale = false;
        }
      } else if (stale) {
        // Best-effort background refresh — the response serves the cached
        // snapshot so page loads never wait on LinkedIn.
        after(async () => {
          try {
            await refreshAccountStats(user.id);
          } catch {
            /* account statistics must never break the analytics page */
          }
        });
      }
    }

    const account: LinkedInAccountStats | null = row?.stats_cache || null;

    return NextResponse.json({
      configured: status.configured,
      connected: status.connected,
      tokenExpired: status.tokenExpired,
      scopes: status.scopes,
      publishEnabled: status.publishEnabled,
      statsEnabled: status.statsEnabled,
      profileAnalyticsEnabled: status.profileAnalyticsEnabled,
      profile: status.profile,
      accountId: status.accountId,
      account,
      accountFetchedAt: fetchedAt,
      accountStale: status.connected && !status.tokenExpired && stale,
      studio,
      demoMode: false,
    });
  }

  if (action === "snapshots") {
    // Manual lifetime profile tracker — the honest fallback while
    // LinkedIn's Community Management API approval is pending. Numbers
    // are entered by the member from their own LinkedIn dashboard.
    const { data, error } = await supabase
      .from("profile_snapshots")
      .select("*")
      .eq("user_id", user.id)
      .order("captured_at", { ascending: true })
      .limit(500);
    if (error) {
      await logEvent({
        category: "db",
        event: "snapshots.list_failed",
        route: "/api/analytics",
        status: 500,
        detail: error.message,
      });
      return NextResponse.json({ error: "Could not load snapshots" }, { status: 500 });
    }
    return NextResponse.json({ snapshots: data || [] });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

/**
 * POST /api/analytics?action=recommend
 * Generates strategy-aware weekly recommendations from the user's real
 * publishing data (or the client-provided summary in demo mode).
 *
 * Cost control: one Gemini call fires per analytics page view, so results are
 * cached in-memory per instance keyed on the data-derived context — the cache
 * self-invalidates the moment posts/pillars/drafts change, and a 30-minute
 * TTL bounds staleness. Saves free-tier quota without any schema change.
 */
const recCache = new Map<string, { at: number; recs: string[] }>();
const REC_TTL_MS = 30 * 60 * 1000;
const REC_CACHE_MAX = 500;

function cacheGet(key: string): string[] | null {
  const hit = recCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > REC_TTL_MS) {
    recCache.delete(key);
    return null;
  }
  return hit.recs;
}

function cacheSet(key: string, recs: string[]) {
  if (recCache.size >= REC_CACHE_MAX) {
    // Drop the oldest entries — bounded memory even under many users.
    const cutoff = Date.now() - REC_TTL_MS;
    for (const [k, v] of recCache) if (v.at < cutoff) recCache.delete(k);
    if (recCache.size >= REC_CACHE_MAX) {
      const first = recCache.keys().next().value;
      if (first) recCache.delete(first);
    }
  }
  recCache.set(key, { at: Date.now(), recs });
}

export async function POST(req: Request) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const demoMode = !isSupabaseConfigured();

  // Demo mode: recommendations run without auth (data comes from the
  // client's localStorage summary; no personal data is read server-side).
  if (!user && !demoMode) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (action === "recommend") {
    let payload: any = {};
    try {
      payload = await req.json();
    } catch {
      payload = {};
    }

    let rows: Array<{ topic: string; impressions: number; engagement: number }> = [];
    let context = "";

    if (user) {
      // Real mode: derive everything from the database — nothing trusted
      // from the client.
      const [postsRes, analyticsRes, pillarsRes, draftsRes, prefsRes] = await Promise.all([
        supabase.from("published_posts").select("*").eq("user_id", user.id),
        supabase.from("post_analytics").select("*").eq("user_id", user.id),
        supabase.from("content_pillars").select("id, name").eq("user_id", user.id),
        supabase
          .from("post_drafts")
          .select("status, created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(20),
        supabase.from("user_preferences").select("*").eq("user_id", user.id).maybeSingle(),
      ]);

      const posts = postsRes.data || [];
      const analytics = analyticsRes.data || [];
      const pillars = pillarsRes.data || [];
      const drafts = draftsRes.data || [];
      const prefs = prefsRes.data;

      const analyticsByPost = new Map(analytics.map((a) => [a.published_post_id, a]));
      rows = posts.map((p) => {
        const a = analyticsByPost.get(p.id);
        const pillar = pillars.find((x) => x.id === p.pillar_id);
        return {
          topic: pillar?.name || "Uncategorised",
          impressions: a?.impressions || 0,
          engagement:
            (a?.reactions || 0) + (a?.comments || 0) + (a?.reposts || 0),
        };
      });

      const byPillar = pillars.map((p) => ({
        name: p.name,
        value: posts.filter((x) => x.pillar_id === p.id).length,
      }));
      const uncategorised = posts.filter(
        (x) => !x.pillar_id || !pillars.some((p) => p.id === x.pillar_id)
      ).length;
      if (uncategorised > 0) byPillar.push({ name: "Uncategorised", value: uncategorised });
      const dataUnavailable = analytics.length === 0 || analytics.every((a) => !a.is_available);
      const scheduledDays =
        Array.isArray(prefs?.publishing_days) && prefs.publishing_days.length
          ? prefs.publishing_days.join(", ")
          : "2, 3, 5 (Tue/Wed/Fri)";

      context = [
        `Posts published: ${posts.length}.`,
        `Posts by pillar: ${byPillar.map((b) => `${b.name} (${b.value})`).join(", ") || "none yet"}.`,
        `Drafts in library: ${drafts.length}.`,
        `LinkedIn engagement metrics: ${dataUnavailable ? "not yet available (integration not connected)" : "available"}.`,
        `Publishing days configured: ${scheduledDays} (IST).`,
      ].join(" ");
    } else {
      // Demo mode: the client sends its locally computed summary.
      rows = Array.isArray(payload?.rows) ? payload.rows : [];
      context = typeof payload?.context === "string" ? payload.context : "";
    }

    // Serve from cache when the underlying numbers haven't changed.
    // Hash keeps the key small even with hundreds of posts.
    const fingerprint = `${context}|${JSON.stringify(rows)}`;
    let h = 5381;
    for (let i = 0; i < fingerprint.length; i++) h = ((h << 5) + h + fingerprint.charCodeAt(i)) | 0;
    const cacheKey = `${user?.id || "demo"}|${h}`;
    const cached = cacheGet(cacheKey);
    if (cached) {
      return NextResponse.json({ recommendations: cached, cached: true });
    }

    try {
      const raw = await aiProvider.generateWeeklyRecommendations(rows, context);
      // Gemini is called with responseMimeType application/json, so the
      // answer often arrives as a JSON array of lines — handle both that
      // and plain newline-separated text.
      let recommendations: string[] = [];
      const trimmed = String(raw || "").trim();
      if (trimmed.startsWith("[")) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) {
            recommendations = parsed.map((x) => String(x).trim()).filter(Boolean);
          }
        } catch {
          /* fall through to line splitting */
        }
      }
      if (!recommendations.length) {
        recommendations = trimmed
          .split("\n")
          .map((l) => l.trim())
          .filter((l) => l && l !== "[" && l !== "]" && !l.startsWith("[") && !l.endsWith("]"))
          .map((l) => l.replace(/^\d+[.)]\s*/, "").replace(/^["',]+|["',]+$/g, ""))
          .filter(Boolean);
      }
      if (!recommendations.length) throw new Error("empty recommendations");
      cacheSet(cacheKey, recommendations);
      return NextResponse.json({ recommendations });
    } catch (e: any) {
      console.error("recommendation generation failed:", e?.message || e);
      return NextResponse.json(
        { error: "Recommendation generation failed", recommendations: [] },
        { status: 502 }
      );
    }
  }

  if (action === "snapshots") {
    // Real mode only: snapshots are personal data stored per user.
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    let body: any = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    const parseCount = (v: unknown): number | null => {
      if (v === null || v === undefined || String(v).trim() === "") return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 100_000_000) return null;
      return Math.round(n);
    };
    const followers = parseCount(body.followers);
    if (followers === null) {
      return NextResponse.json(
        { error: "followers must be a non-negative number" },
        { status: 400 }
      );
    }

    // One snapshot per IST calendar day keeps the trend meaningful;
    // corrections go through delete + re-log.
    const istDay = (d: Date) =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(d);
    const { data: latest } = await supabase
      .from("profile_snapshots")
      .select("captured_at")
      .eq("user_id", user.id)
      .order("captured_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latest && istDay(new Date(latest.captured_at)) === istDay(new Date())) {
      return NextResponse.json(
        {
          error:
            "A snapshot was already logged today (IST). Delete it first if you need to correct the numbers.",
        },
        { status: 409 }
      );
    }

    const { data, error } = await supabase
      .from("profile_snapshots")
      .insert({
        user_id: user.id,
        followers,
        profile_views: parseCount(body.profileViews),
        search_appearances: parseCount(body.searchAppearances),
      })
      .select()
      .single();
    if (error) {
      await logEvent({
        category: "db",
        event: "snapshots.save_failed",
        route: "/api/analytics",
        status: 500,
        detail: error.message,
      });
      return NextResponse.json({ error: "Could not save snapshot" }, { status: 500 });
    }
    return NextResponse.json({ snapshot: data });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

/**
 * DELETE /api/analytics?action=snapshots&id=…
 * Removes one of the caller's own profile snapshots (RLS also guards it).
 */
export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");
  const id = searchParams.get("id");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (action !== "snapshots" || !id) {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }
  const { error } = await supabase
    .from("profile_snapshots")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);
  if (error) {
    await logEvent({
      category: "db",
      event: "snapshots.delete_failed",
      route: "/api/analytics",
      status: 500,
      detail: error.message,
    });
    return NextResponse.json({ error: "Could not delete snapshot" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
