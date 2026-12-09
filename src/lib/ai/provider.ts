import { OpenAI } from "openai";
import { geminiComplete, geminiConfigured, parseJsonLoose } from "./gemini";
import { MASTER_STRATEGY, STRATEGY_CORE } from "./strategy";
import type { BrandProfile, PostApproach, ResearchTopic } from "@/types";

export interface GeneratedDraft {
  approach: PostApproach;
  title: string | null;
  body: string;
  hashtags: string[];
  reasoning: string; // why this angle fits the profile
  fit_score?: number | null; // Part 17 QC self-score, 0-100
}

export type AIEngine = "gemini" | "openai" | "demo";

export interface AIGeneration {
  drafts: GeneratedDraft[];
  engine: AIEngine;
}

export interface AIProvider {
  generateDraftsDetailed(
    topic: ResearchTopic,
    brand: BrandProfile,
    count?: number
  ): Promise<AIGeneration>;
  generateDrafts(
    topic: ResearchTopic,
    brand: BrandProfile,
    count?: number
  ): Promise<GeneratedDraft[]>;
  scoreProfileFit(
    draftBody: string,
    brand: BrandProfile
  ): Promise<{ score: number; reasons: string[]; flags: string[] }>;
  generateWeeklyRecommendations(
    analytics: Array<{ topic: string; impressions: number; engagement: number }>,
    context?: string
  ): Promise<string>;
}

const APPROACHES: PostApproach[] = [
  "educational",
  "personal_observation",
  "contrarian",
  "industry_analysis",
  "student_learning",
  "business_implications",
  "technology_implications",
  "career_implications",
  "question_led",
];

const DRAFT_SYSTEM = `${MASTER_STRATEGY}

# OUTPUT CONTRACT (the app consumes this JSON — never answer conversationally)

Return only one JSON object:
{ "drafts": [{ "approach", "title", "body", "hashtags", "reasoning", "fit_score" }] }

- "approach": one of ${APPROACHES.join(", ")}.
- "body": one complete, copy-ready LinkedIn post for the topic in the user message. Do NOT put hashtags inside the body — they belong in the "hashtags" array. Follow the strategy above: pick the strongest of five candidate hooks, use Trailer -> Meat -> Summary/CTA, short mobile-friendly paragraphs, one central idea, honest student voice, no banned generic openings.
- "hashtags": exactly 2-3 topic-specific tags WITH the "#" prefix (e.g. "#FinTech").
- "reasoning": one sentence on why this angle fits the user's profile and which pillar it serves.
- "fit_score": your Part 17 quality-control self-assessment for this draft, 0-100 (average of the ten checklist dimensions x 10). Be honest — never inflate.
- Generate genuinely different drafts: different hook structures, no repeated hook formula.
- You cannot ask questions here. If context is missing, stay strictly within the real experiences and projects documented above and note the gap in "reasoning" — never invent details.
`.trim();

function draftUserPrompt(topic: ResearchTopic, brand: BrandProfile, count: number, selected: PostApproach[]): string {
  const projects = Array.isArray(brand.experiences_projects)
    ? brand.experiences_projects.map((p: any) => (typeof p === "string" ? p : p?.name || p?.title)).filter(Boolean)
    : brand.experiences_projects && typeof brand.experiences_projects === "object"
      ? Object.values(brand.experiences_projects as Record<string, any>).map((p: any) => (typeof p === "string" ? p : p?.name || p?.title)).filter(Boolean)
      : [];
  return `
Topic: ${topic.title}
Category: ${topic.category || "General"}
Summary: ${topic.summary || ""}
Why trending: ${topic.why_trending || ""}
Why relevant: ${topic.why_relevant || ""}
Suggested angle: ${topic.suggested_angle || ""}
Evidence: ${JSON.stringify(topic.evidence || {})}
Claim type: ${topic.claim_type || "reported_claim"}

Profile:
- ${brand.positioning}
- ${brand.education}, ${brand.current_stage}
- Location: ${brand.location}
- Interests: ${(brand.technical_interests || []).join(", ")}
- Career: ${(brand.career_interests || []).join(", ")}
- Tone: ${brand.writing_tone}
- Leadership & work: ${(brand.leadership_experiences || []).join("; ") || "none listed"}
${projects.length ? `- Projects: ${projects.join("; ")}` : ""}
- Goals: ${(brand.professional_goals || []).join("; ")}

Generate ${count} drafts with these approaches: ${selected.join(", ")}.
`.trim();
}

function pickApproaches(count: number): PostApproach[] {
  return [...APPROACHES].sort(() => 0.5 - Math.random()).slice(0, count);
}

function normalizeDrafts(parsed: any, count: number): GeneratedDraft[] {
  const drafts = (parsed?.drafts || [])
    .map((d: any) => ({
      approach: (d.approach || "educational") as PostApproach,
      title: d.title || null,
      body: d.body || "",
      hashtags: Array.isArray(d.hashtags) ? d.hashtags : [],
      reasoning: d.reasoning || "",
      fit_score:
        typeof d.fit_score === "number" && Number.isFinite(d.fit_score)
          ? Math.max(0, Math.min(100, Math.round(d.fit_score)))
          : null,
    }))
    .filter((d: GeneratedDraft) => d.body.trim().length > 0);
  return drafts.slice(0, count);
}

/* -------------------------------------------------------------------------- */
/* Provider: Google Gemini (free tier)                                        */
/* -------------------------------------------------------------------------- */

class GeminiProvider implements AIProvider {
  async generateDraftsDetailed(
    topic: ResearchTopic,
    brand: BrandProfile,
    count = 3
  ): Promise<AIGeneration> {
    const selected = pickApproaches(count);

    if (!geminiConfigured()) {
      return { drafts: selected.map((a) => demoDraft(topic, brand, a)), engine: "demo" };
    }

    const raw = await geminiComplete(
      DRAFT_SYSTEM,
      draftUserPrompt(topic, brand, count, selected)
    );
    const drafts = raw ? normalizeDrafts(parseJsonLoose(raw), count) : [];

    if (drafts.length === 0) {
      return { drafts: selected.map((a) => demoDraft(topic, brand, a)), engine: "demo" };
    }
    while (drafts.length < count) {
      drafts.push(demoDraft(topic, brand, selected[drafts.length]));
    }
    return { drafts, engine: "gemini" };
  }

  async generateDrafts(topic: ResearchTopic, brand: BrandProfile, count = 3) {
    return (await this.generateDraftsDetailed(topic, brand, count)).drafts;
  }

  async scoreProfileFit(
    draftBody: string,
    brand: BrandProfile
  ): Promise<{ score: number; reasons: string[]; flags: string[] }> {
    if (!geminiConfigured()) return demoScore(draftBody, brand);

    const system = `${STRATEGY_CORE}

You evaluate how well a LinkedIn draft fits the user's profile and content strategy.
Profile context: ${brand.positioning}. ${brand.education}, ${brand.current_stage}, ${brand.location}.
Interests: ${(brand.technical_interests || []).join(", ")}. Career: ${(brand.career_interests || []).join(", ")}.
Tone: ${brand.writing_tone}. Dislikes: ${(brand.topics_dislike || []).join(", ") || "none"}.

Score 0-100 strictly against the Part 17 QC checklist (hook, relevance, authenticity, value, readability, originality, credibility, positioning) and the hard authenticity rules:
- Fake expertise, invented statistics/experiences, generic AI-speak, engagement bait or off-pillar content must score below 50.
- Learning/experiment framing that matches the student identity scores well.
- Do not inflate scores.

Return JSON: { score: number (0-100), reasons: string[], flags: string[] }
`.trim();

    const raw = await geminiComplete(system, `Draft:\n${draftBody}`);
    const parsed = raw ? parseJsonLoose<any>(raw) : null;
    if (parsed && typeof parsed.score === "number") {
      return {
        score: Math.max(0, Math.min(100, Math.round(parsed.score))),
        reasons: Array.isArray(parsed.reasons) ? parsed.reasons : [],
        flags: Array.isArray(parsed.flags) ? parsed.flags : [],
      };
    }
    return demoScore(draftBody, brand);
  }

  async generateWeeklyRecommendations(
    analytics: Array<{ topic: string; impressions: number; engagement: number }>,
    context?: string
  ): Promise<string> {
    if (!geminiConfigured()) return demoRecommendations();

    const system = `${STRATEGY_CORE}

You are the user's weekly LinkedIn content strategist. Given their analytics data, write 3-4 concise, practical recommendations.

Output format: return ONLY a JSON array of 3-4 strings — one recommendation per string. No numbering, no preamble, no sign-off, no extra keys.

Cover, based ONLY on the data provided (never invent metrics):
- What worked and what did not
- Which topics/pillars attracted the right audience
- What to test next week (hook style, format, pillar mix or posting day) as part of a four-week experiment

Keep it practical, brief and human. No clichés, no guaranteed-algorithm claims, no engagement-bait advice.
`.trim();

    const userMsg = `Analytics: ${JSON.stringify(analytics)}${context ? `\nContext: ${context}` : ""}`;
    const raw = await geminiComplete(system, userMsg);
    return raw || demoRecommendations();
  }
}

/* -------------------------------------------------------------------------- */
/* Provider: OpenAI (optional — only used if OPENAI_API_KEY exists)           */
/* -------------------------------------------------------------------------- */

class OpenAIProvider implements AIProvider {
  private client: OpenAI | null = null;

  private getClient(): OpenAI {
    if (!this.client) {
      this.client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || "" });
    }
    return this.client;
  }

  private async chat(messages: { role: string; content: string }[]) {
    const completion = await this.getClient().chat.completions.create(
      {
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        messages: messages as any,
        temperature: 0.7,
        response_format: { type: "json_object" },
      } as any
    );
    return completion.choices[0]?.message?.content || "{}";
  }

  async generateDraftsDetailed(
    topic: ResearchTopic,
    brand: BrandProfile,
    count = 3
  ): Promise<AIGeneration> {
    const selected = pickApproaches(count);
    if (!process.env.OPENAI_API_KEY) {
      return { drafts: selected.map((a) => demoDraft(topic, brand, a)), engine: "demo" };
    }
    try {
      const raw = await this.chat([
        { role: "system", content: DRAFT_SYSTEM },
        { role: "user", content: draftUserPrompt(topic, brand, count, selected) },
      ]);
      const drafts = normalizeDrafts(parseJsonLoose(raw), count);
      if (drafts.length === 0) {
        return { drafts: selected.map((a) => demoDraft(topic, brand, a)), engine: "demo" };
      }
      return { drafts, engine: "openai" };
    } catch (e) {
      console.error("OpenAI generation failed", e);
      return { drafts: selected.map((a) => demoDraft(topic, brand, a)), engine: "demo" };
    }
  }

  async generateDrafts(topic: ResearchTopic, brand: BrandProfile, count = 3) {
    return (await this.generateDraftsDetailed(topic, brand, count)).drafts;
  }

  async scoreProfileFit(draftBody: string, brand: BrandProfile) {
    if (!process.env.OPENAI_API_KEY) return demoScore(draftBody, brand);
    try {
      const raw = await this.chat([
        {
          role: "system",
          content: `${STRATEGY_CORE}

You evaluate how well a LinkedIn draft fits the user's profile and content strategy. Score 0-100 strictly against the Part 17 QC checklist and hard authenticity rules (fake expertise, invented stats, generic AI-speak or off-pillar content score below 50; never inflate). Profile: ${brand.positioning}. ${brand.education}, ${brand.current_stage}.
Return JSON: { score, reasons, flags }.`,
        },
        { role: "user", content: `Draft:\n${draftBody}` },
      ]);
      return JSON.parse(raw);
    } catch {
      return demoScore(draftBody, brand);
    }
  }

  async generateWeeklyRecommendations(
    analytics: Array<{ topic: string; impressions: number; engagement: number }>,
    context?: string
  ): Promise<string> {
    if (!process.env.OPENAI_API_KEY) return demoRecommendations();
    try {
      return await this.chat([
        {
          role: "system",
          content: `${STRATEGY_CORE}

You are the user's weekly LinkedIn content strategist. Given analytics data, write 3-4 concise, practical recommendations — what worked, what didn't, which pillars found the right audience, what to test next week. Return ONLY a JSON array of 3-4 strings. Use only the data provided; no invented metrics, no clichés, no guaranteed-algorithm claims.`,
        },
        {
          role: "user",
          content: `Analytics: ${JSON.stringify(analytics)}${context ? `\nContext: ${context}` : ""}`,
        },
      ]);
    } catch {
      return demoRecommendations();
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Provider: local templates (no key — always available as a fallback)        */
/* -------------------------------------------------------------------------- */

class DemoProvider implements AIProvider {
  async generateDraftsDetailed(topic: ResearchTopic, brand: BrandProfile, count = 3): Promise<AIGeneration> {
    const selected = pickApproaches(count);
    return { drafts: selected.map((a) => demoDraft(topic, brand, a)), engine: "demo" };
  }
  async generateDrafts(topic: ResearchTopic, brand: BrandProfile, count = 3) {
    return (await this.generateDraftsDetailed(topic, brand, count)).drafts;
  }
  async scoreProfileFit(draftBody: string, brand: BrandProfile) {
    return demoScore(draftBody, brand);
  }
  async generateWeeklyRecommendations(
    _analytics?: Array<{ topic: string; impressions: number; engagement: number }>,
    _context?: string
  ) {
    return demoRecommendations();
  }
}

/* -------------------------------------------------------------------------- */
/* Selection                                                                   */
/* -------------------------------------------------------------------------- */

export function activeEngine(): AIEngine {
  if (geminiConfigured()) return "gemini";
  if (process.env.OPENAI_API_KEY) return "openai";
  return "demo";
}

function getProvider(): AIProvider {
  if (geminiConfigured()) return new GeminiProvider();
  if (process.env.OPENAI_API_KEY) return new OpenAIProvider();
  return new DemoProvider();
}

export const aiProvider: AIProvider = {
  generateDraftsDetailed: (t, b, c) => getProvider().generateDraftsDetailed(t, b, c),
  generateDrafts: (t, b, c) => getProvider().generateDrafts(t, b, c),
  scoreProfileFit: (d, b) => getProvider().scoreProfileFit(d, b),
  generateWeeklyRecommendations: (a, c) => getProvider().generateWeeklyRecommendations(a, c),
};

/* ---------- Local fallbacks (no API key) ---------- */

function demoDraft(topic: ResearchTopic, brand: BrandProfile, approach: PostApproach): GeneratedDraft {
  const labelMap: Record<PostApproach, string> = {
    educational: "Educational explanation",
    personal_observation: "Personal observation",
    contrarian: "Contrarian perspective",
    industry_analysis: "Industry analysis",
    student_learning: "Student learning perspective",
    business_implications: "Business implications",
    technology_implications: "Technology implications",
    career_implications: "Career implications",
    question_led: "Question-led discussion",
  };

  const body = `
I've been reading about ${topic.title}. ${topic.summary || ""}

As a second-year CSE + MBA student at Nirma University, I'm still figuring out how ${(brand.technical_interests || []).slice(0, 2).join(" and ")} fits into ${(brand.career_interests || []).slice(0, 2).join(" and ")}. This isn't expert commentary — it's my attempt to connect what I'm learning with what's happening in the market.

${topic.why_trending || ""} What stands out to me is ${topic.suggested_angle || "the gap between the headline and what it means for people early in their careers"}.

I'd love to hear how others are thinking about this. Are you tracking this space, or is it noise for now?
`.trim();

  const tags = [
    `#${(brand.technical_interests || [])[0] || "Tech"}`.replace(/#+/g, "#"),
    `#${(brand.career_interests || [])[0] || "Career"}`.replace(/#+/g, "#"),
    "#Learning",
  ].slice(0, 3);

  return {
    approach,
    title: `${labelMap[approach]} — ${topic.title}`,
    body,
    hashtags: tags,
    reasoning: `Template draft for ${approach}. Connects ${topic.title} to the student profile. Add GEMINI_API_KEY for fully original drafts.`,
    fit_score: null,
  };
}

function demoScore(
  draftBody: string,
  brand: BrandProfile
): { score: number; reasons: string[]; flags: string[] } {
  let score = 75;
  const reasons: string[] = [];
  const flags: string[] = [];

  const lower = draftBody.toLowerCase();
  if (lower.includes("expert") || lower.includes("guru") || lower.includes("authority")) {
    score -= 20;
    flags.push("Avoid claiming expertise you don't hold yet.");
  }
  if (lower.includes("i built") || lower.includes("my company")) {
    score -= 10;
    flags.push("First-person claims should stay truthful to your student experience.");
  }
  if ((brand.topics_dislike || []).some((t) => lower.includes(t.toLowerCase()))) {
    score -= 15;
    flags.push("Touches on a topic you've marked as disliked.");
  }
  if (score >= 80) reasons.push("Strong alignment with your tech × finance × business positioning.");
  if (score >= 60) reasons.push("Tone reads as a curious learner, not an expert.");

  return { score: Math.max(0, Math.min(100, score)), reasons, flags };
}

function demoRecommendations(): string {
  return [
    "Publish at your configured IST slots consistently (2-3 posts/week — Tue/Wed/Fri by default) before optimising anything else.",
    "Question-led hooks earn more replies than statements — keep closing posts with one genuine question.",
    "Lead with Technology & AI and FinTech & Quant while your audience forms; keep the four pillars in rotation.",
    "Connect LinkedIn in Integrations to replace this guidance with recommendations based on real metrics.",
  ].join("\n");
}
