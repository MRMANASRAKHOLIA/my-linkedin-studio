// ---------------------------------------------------------------------------
// Pure scoring for live research topics. Shared by the Supabase research
// engine and the keyless demo route so both produce identical rankings.
// ---------------------------------------------------------------------------

import type { FetchedTopic } from "./rss";

export interface ScoredTopicRow {
  id: string;
  title: string;
  url: string;
  publisher: string;
  published_at: string;
  category: string;
  summary: string;
  why_trending: string;
  why_relevant: string;
  suggested_angle: string;
  evidence: Record<string, unknown>;
  trend_score: number;
  profile_relevance_score: number;
  freshness_score: number;
  composite_score: number;
  claim_type: FetchedTopic["claimType"];
  is_rejected: boolean;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

const DEFAULT_KEYWORDS = [
  "ai", "fintech", "upi", "sebi", "rbi", "npci", "gift city", "ifsca",
  "quant", "analytics", "product", "startup", "banking", "payments",
  "software", "engineering", "careers", "students", "learning",
];

function hashId(input: string): string {
  // djb2 — deterministic across server/client, no crypto dependency.
  let h = 5381;
  for (let i = 0; i < input.length; i++) {
    h = ((h << 5) + h + input.charCodeAt(i)) >>> 0;
  }
  return `topic-${h.toString(36)}`;
}

export function freshnessScore(publishedAt: string): number {
  const days = (Date.now() - new Date(publishedAt).getTime()) / 86400000;
  if (days <= 1) return 100;
  if (days <= 3) return 80;
  if (days <= 7) return 60;
  if (days <= 14) return 40;
  return 20;
}

function profileRelevance(topic: FetchedTopic, keywords: string[]): number {
  const text = `${topic.title} ${topic.summary} ${topic.category}`.toLowerCase();
  const hits = keywords.filter((k) => k && text.includes(k.toLowerCase())).length;
  return Math.min(40 + hits * 8, 100);
}

function pillarAlignment(category: string, pillars: Array<{ name: string; weight: number }>): number {
  const match = pillars.find((p) => p.name.toLowerCase() === category.toLowerCase());
  return match ? Math.min(50 + match.weight, 100) : 45;
}

const ANGLE_BY_CATEGORY: Record<string, string> = {
  "FinTech & Quant": "Share your learner's take: what the headline gets right, and what it glosses over for people early in their careers.",
  "Technology & AI": "Connect the trend to what you're actually learning now — and ask practitioners what they're seeing on the ground.",
  "GIFT City": "Explain the policy/infrastructure angle in plain language and ask what outsiders consistently get wrong.",
  "Business & Analytics": "Break down the business logic behind the news and what it signals for analysts and operators.",
  "Leadership & Building": "Reflect honestly on how this changes how students should build teams, habits and systems.",
};

/**
 * Score live topics: freshness × profile relevance × pillar alignment ×
 * evidence quality, blended into a 0-100 composite. Returns rows shaped
 * exactly like the `research_topics` table so every screen can consume them.
 */
export function scoreTopics(
  topics: FetchedTopic[],
  pillars: Array<{ name: string; weight: number }> = [],
  extraKeywords: string[] = []
): ScoredTopicRow[] {
  const keywords = [
    ...DEFAULT_KEYWORDS,
    ...pillars.flatMap((p) => p.name.toLowerCase().split(/\s+|&/)),
    ...extraKeywords,
  ].map((k) => k.trim()).filter(Boolean);

  const now = new Date().toISOString();

  const scored = topics.map((t) => {
    const freshness = freshnessScore(t.publishedAt);
    const relevance = profileRelevance(t, keywords);
    const alignment = pillarAlignment(t.category, pillars);
    const evidenceQuality = t.claimType === "verified_fact" ? 90 : 70;
    const discussion = Math.min(60 + Math.round(freshness / 5), 100);

    const trend = Math.round(
      freshness * 0.3 + relevance * 0.3 + alignment * 0.2 + evidenceQuality * 0.1 + discussion * 0.1
    );
    const composite = Math.round(trend * 0.6 + relevance * 0.4);
    const matchedPillar = pillars.find((p) => p.name.toLowerCase() === t.category.toLowerCase());

    return {
      id: hashId(t.title),
      title: t.title,
      url: t.url,
      publisher: t.publisher,
      published_at: t.publishedAt,
      category: t.category,
      summary: t.summary,
      why_trending: t.whyTrending,
      why_relevant: matchedPillar
        ? `Matches your “${matchedPillar.name}” pillar (${matchedPillar.weight}% of your content mix).`
        : `Touches themes adjacent to your ${pillars.map((p) => p.name).join(", ") || "content"} positioning.`,
      suggested_angle:
        ANGLE_BY_CATEGORY[t.category] ||
        "Share what you understand, what you don't yet, and one question for people working in this space.",
      evidence: t.evidence,
      trend_score: trend,
      profile_relevance_score: relevance,
      freshness_score: freshness,
      composite_score: composite,
      claim_type: t.claimType,
      is_rejected: relevance < 30,
      rejection_reason: relevance < 30 ? "No meaningful relationship to professional identity" : null,
      created_at: now,
      updated_at: now,
    } satisfies ScoredTopicRow;
  });

  scored.sort((a, b) => b.composite_score - a.composite_score);
  return scored;
}
