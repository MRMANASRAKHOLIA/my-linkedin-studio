"use server";

import { createClient } from "@/lib/supabase/server";
import { fetchLiveTopics } from "./rss";
import { scoreTopics, type ScoredTopicRow } from "./scoring";
import type { SourceReference, BrandProfile, ContentPillar } from "@/types";

export interface ResearchResult {
  topics: ScoredTopicRow[];
  sources: SourceReference[];
  demoMode: boolean;
  live: boolean;
}

/**
 * Runs live research: pulls fresh headlines from Google News RSS (free, no
 * API key), scores them against the user's brand profile + content pillars,
 * and persists everything to Supabase.
 */
export async function runResearch(userId: string): Promise<ResearchResult> {
  const supabase = await createClient();

  const [{ data: brand }, { data: pillars }] = await Promise.all([
    supabase.from("brand_profiles").select("*").eq("user_id", userId).single(),
    supabase
      .from("content_pillars")
      .select("*")
      .eq("user_id", userId)
      .eq("is_active", true)
      .order("sort_order", { ascending: true }),
  ]);

  const brandProfile = (brand as BrandProfile | null) ?? null;
  const activePillars = (pillars as ContentPillar[] | null) ?? [];

  const fetched = await fetchLiveTopics(activePillars);
  const keywords = [
    ...(brandProfile?.technical_interests || []),
    ...(brandProfile?.career_interests || []),
    ...(brandProfile?.topics_like || []),
  ];
  const scored = scoreTopics(fetched, activePillars, keywords);

  // Persist sources (deduped by URL hash) — best effort, never blocks research.
  const storedSources: SourceReference[] = [];
  for (const topic of scored.slice(0, 20)) {
    try {
      const hash = await hashUrl(topic.url);
      const { data: existing } = await supabase
        .from("source_references")
        .select("id")
        .eq("user_id", userId)
        .eq("content_hash", hash)
        .maybeSingle();

      let sourceId: string | null = existing?.id || null;
      if (!sourceId) {
        const { data: inserted } = await supabase
          .from("source_references")
          .insert({
            user_id: userId,
            url: topic.url,
            title: topic.title,
            publisher: topic.publisher,
            published_at: topic.published_at,
            content_hash: hash,
            type: "news",
            credibility_score: topic.claim_type === "verified_fact" ? 85 : 60,
          })
          .select("id")
          .single();
        sourceId = inserted?.id || null;
      }
      storedSources.push({
        id: sourceId || "",
        user_id: userId,
        url: topic.url,
        title: topic.title,
        publisher: topic.publisher,
        published_at: topic.published_at,
        fetched_at: new Date().toISOString(),
        content_hash: hash,
        type: "news",
        raw_content: null,
        credibility_score: topic.claim_type === "verified_fact" ? 85 : 60,
        created_at: new Date().toISOString(),
      });
    } catch (e) {
      console.error("source store failed", e);
    }
  }

  // Persist scored topics (upsert on user + title so re-runs refresh them).
  for (const t of scored) {
    try {
      await supabase.from("research_topics").upsert(
        {
          user_id: userId,
          title: t.title,
          category: t.category,
          summary: t.summary,
          why_trending: t.why_trending,
          why_relevant: t.why_relevant,
          suggested_angle: t.suggested_angle,
          evidence: t.evidence,
          trend_score: t.trend_score,
          profile_relevance_score: t.profile_relevance_score,
          freshness_score: t.freshness_score,
          composite_score: t.composite_score,
          claim_type: t.claim_type,
          is_rejected: t.is_rejected,
          rejection_reason: t.rejection_reason,
        },
        { onConflict: "user_id, title" }
      );
    } catch (e) {
      console.error("topic store failed", e);
    }
  }

  return {
    topics: scored,
    sources: storedSources,
    demoMode: false,
    live: scored.length > 0,
  };
}

async function hashUrl(url: string): Promise<string> {
  const encoder = new TextEncoder();
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(url));
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
