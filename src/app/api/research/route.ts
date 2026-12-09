import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { runResearch } from "@/lib/research/engine";
import { fetchLiveTopics } from "@/lib/research/rss";
import { scoreTopics } from "@/lib/research/scoring";
import { isSupabaseConfigured } from "@/lib/demo/config";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// Pillars used when the client can't send its own (defaults match Brand Settings).
const DEFAULT_PILLARS = [
  { name: "Technology & AI", weight: 30 },
  { name: "FinTech & Quant", weight: 25 },
  { name: "Business & Analytics", weight: 20 },
  { name: "Leadership & Building", weight: 15 },
  { name: "GIFT City", weight: 10 },
];

function parsePillars(raw: string | null) {
  if (!raw) return DEFAULT_PILLARS;
  const rows = raw
    .split("|")
    .map((chunk) => {
      const idx = chunk.lastIndexOf(":");
      if (idx === -1) return { name: chunk.trim(), weight: 20 };
      const weight = Number(chunk.slice(idx + 1));
      return { name: chunk.slice(0, idx).trim(), weight: Number.isFinite(weight) ? weight : 20 };
    })
    .filter((p) => p.name);
  return rows.length ? rows : DEFAULT_PILLARS;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Demo mode (no Supabase): serve live research without auth. No personal
  // data is read or written — headlines come from public Google News RSS.
  if (!user) {
    if (!isSupabaseConfigured()) {
      if (action === "run") {
        const pillars = parsePillars(searchParams.get("pillars"));
        const keywords = (searchParams.get("keywords") || "")
          .split("|")
          .map((k) => k.trim())
          .filter(Boolean);

        const fetched = await fetchLiveTopics(pillars);
        const topics = scoreTopics(fetched, pillars, keywords);
        return NextResponse.json({
          topics,
          live: topics.length > 0,
          source: "Google News RSS",
          demoMode: true,
        });
      }
      if (action === "list") {
        // The demo backend serves stored topics from localStorage instead.
        return NextResponse.json({ topics: [], demoMode: true });
      }
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (action === "run") {
    // Research fetches RSS feeds and scores with AI — cap per user.
    const rl = await rateLimit("research:run", user.id, 6, 600);
    if (!rl.ok) return tooManyRequests(rl.retryAfterSeconds);

    const result = await runResearch(user.id);
    return NextResponse.json(result);
  }

  if (action === "list") {
    const { data } = await supabase
      .from("research_topics")
      .select("*")
      .eq("user_id", user.id)
      .order("composite_score", { ascending: false });
    return NextResponse.json({ topics: data || [] });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
