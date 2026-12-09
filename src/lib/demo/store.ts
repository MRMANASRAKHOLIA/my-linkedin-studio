"use client";

// ---------------------------------------------------------------------------
// Demo backend — a complete localStorage-backed data layer used when Supabase
// is not configured. It mirrors every /api route so the deployed site is
// fully functional (auth, research, drafts, calendar, queue, analytics,
// brand, settings, ideas) with zero external services.
//
// Content data is NOT seeded: research runs against live Google News RSS,
// ideas are computed from those live topics, and drafts are created by the
// AI generation endpoint (Gemini free tier when GEMINI_API_KEY is set).
// ---------------------------------------------------------------------------

import { ideasFromTopics, mergeIdeas } from "@/lib/ideas/compute";
import { isSupabaseConfigured } from "@/lib/demo/config";

export type DemoUser = { id: string; email: string };

const KEYS = {
  user: "mls:user",
  drafts: "mls:drafts",
  topics: "mls:topics",
  scheduled: "mls:scheduled",
  published: "mls:published",
  ideas: "mls:ideas",
  pillars: "mls:pillars",
  profile: "mls:profile",
  prefs: "mls:prefs",
  linkedin: "mls:linkedin",
};

// ------------------------------- storage ---------------------------------

function read<T>(key: string, seed: () => T): T {
  if (typeof window === "undefined") return seed();
  try {
    const raw = window.localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    /* corrupted storage — reseed below */
  }
  const value = seed();
  write(key, value);
  return value;
}

function write(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable */
  }
}

function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** IST wall-clock time as a UTC ISO string (app runs on IST schedule). */
function istIso(daysAhead: number, hour = 9): string {
  const now = Date.now();
  const istNow = new Date(now + 330 * 60000); // wall clock in IST
  const target = new Date(istNow);
  target.setUTCDate(target.getUTCDate() + daysAhead);
  target.setUTCHours(hour, 0, 0, 0);
  return new Date(target.getTime() - 330 * 60000).toISOString();
}

// ------------------------------- auth ------------------------------------

export function hasDemoSession(): boolean {
  if (typeof window === "undefined") return false;
  // Real mode: any leftover demo session in localStorage is inert — the
  // signed-in Supabase user is the only identity.
  if (isSupabaseConfigured()) return false;
  return Boolean(window.localStorage.getItem(KEYS.user));
}

export function getDemoUser(): DemoUser | null {
  if (typeof window === "undefined") return null;
  // Real mode: ignore stale demo sessions so the UI never shows a leftover
  // demo identity instead of the actual signed-in account.
  if (isSupabaseConfigured()) return null;
  try {
    const raw = window.localStorage.getItem(KEYS.user);
    return raw ? (JSON.parse(raw) as DemoUser) : null;
  } catch {
    return null;
  }
}

export function signInDemo(email: string): DemoUser {
  const user: DemoUser = { id: uid(), email: email || "demo@studio.app" };
  write(KEYS.user, user);
  return user;
}

export function signOutDemo() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEYS.user);
  } catch {}
}

// ------------------------------- seeds -----------------------------------
// Only *user configuration* is seeded (pillars, profile, prefs). All content
// — topics, ideas, drafts, scheduled and published posts — starts empty and
// is filled with real-time data from live APIs or the user's own actions.

function seedPillars() {
  return [
    { id: uid(), name: "Technology & AI", weight: 30, is_active: true, sort_order: 1 },
    { id: uid(), name: "FinTech & Quant", weight: 25, is_active: true, sort_order: 2 },
    { id: uid(), name: "Business & Analytics", weight: 20, is_active: true, sort_order: 3 },
    { id: uid(), name: "Leadership & Building", weight: 15, is_active: true, sort_order: 4 },
    { id: uid(), name: "GIFT City", weight: 10, is_active: true, sort_order: 5 },
  ];
}

function seedProfile() {
  return {
    positioning: "Technology × Finance × Business × Leadership",
    education: "B.Tech CSE + MBA, Nirma University, Ahmedabad",
    current_stage: "Second year",
    location: "Ahmedabad, Gujarat, India",
    writing_tone: "Curious, analytical, human — a student who learns in public",
    technical_interests: ["C++", "DSA", "Python", "SQL", "AI", "software engineering", "Power BI", "Data Analytics"],
    career_interests: ["FinTech", "Quantitative Finance", "Product Management", "Business Analytics", "AI"],
    leadership_experiences: [
      "TEDxThaltej Youth — Head of Creation",
      "TEDxIIT Gandhinagar — Outreach Specialist",
      "CollabX — Head of Finance & HR",
      "Enrichmentors — Brand Manager",
      "InAmigos — Graphic Design Intern",
    ],
    topics_like: ["fintech", "AI", "markets", "product", "career growth", "GIFT City", "quant", "analytics"],
    topics_dislike: ["Get-rich-quick trading", "Fake hustle stories", "Engagement bait"],
    experiences_projects: [
      "VenturePulse AI — startup unit economics and valuation (ongoing)",
      "DRISHTIWATCH / SatQuery AI — satellite data temporal comparison (ongoing)",
      "C++ and DSA learning journey",
      "Python-based finance and analytics projects",
      "Business intelligence / dashboard projects",
    ],
    professional_goals: [
      "Work at the tech × finance intersection",
      "Build a public learning record",
      "Attract FinTech / product / analytics internship opportunities",
    ],
  };
}

function seedPrefs() {
  return {
    publishing_frequency_per_week: 3,
    publishing_days: [2, 3, 5],
    publishing_time: "09:00",
    timezone: "Asia/Kolkata",
    auto_mode: false,
    max_posts_per_week: 3,
    fact_check_required: true,
    emergency_pause: false,
    notify_on_publish: true,
    topic_exclusions: ["Crypto price speculation"],
    restricted_subjects: ["Political commentary"],
  };
}

// ------------------------- public data accessors --------------------------

export const store = {
  getTopics: () => read<any[]>(KEYS.topics, () => []),
  saveTopics: (rows: unknown[]) => write(KEYS.topics, rows),

  getDrafts: () => read<any[]>(KEYS.drafts, () => []),
  saveDrafts: (rows: unknown[]) => write(KEYS.drafts, rows),

  getScheduled: () => read<any[]>(KEYS.scheduled, () => []),
  saveScheduled: (rows: unknown[]) => write(KEYS.scheduled, rows),

  getPublished: () => read<any[]>(KEYS.published, () => []),
  savePublished: (rows: unknown[]) => write(KEYS.published, rows),

  getIdeas: () => read<any[]>(KEYS.ideas, () => []),
  saveIdeas: (rows: unknown[]) => write(KEYS.ideas, rows),

  getPillars: () => read(KEYS.pillars, seedPillars),
  savePillars: (rows: unknown[]) => write(KEYS.pillars, rows),

  getProfile: () => read(KEYS.profile, seedProfile),
  saveProfile: (row: unknown) => write(KEYS.profile, row),

  getPrefs: () => read(KEYS.prefs, seedPrefs),
  savePrefs: (row: unknown) => write(KEYS.prefs, row),

  getLinkedIn: () => read(KEYS.linkedin, () => ({ connected: false })),
  saveLinkedIn: (row: unknown) => write(KEYS.linkedin, row),
};

/**
 * Persist AI-generated drafts returned by the live /api/drafts endpoint and
 * return the saved rows (with ids) so the UI and store stay in sync.
 */
export function saveGeneratedDrafts(rows: any[]): any[] {
  const saved = rows.map((d) => ({
    id: uid(),
    title: d.title ?? null,
    body: d.body ?? "",
    hashtags: Array.isArray(d.hashtags) ? d.hashtags : [],
    approach: d.approach || "educational",
    reasoning: d.reasoning || "",
    profile_fit_score: d.profile_fit_score ?? d.fit_score ?? null,
    pillar: d.pillar ?? null,
    status: d.status || "draft",
    version: d.version || 1,
    engine: d.engine ?? null,
    created_at: new Date().toISOString(),
  }));
  store.saveDrafts([...saved, ...store.getDrafts()]);
  return saved;
}

/**
 * Ensure live research topics exist in the local store. Calls the server's
 * /api/research?action=run (Google News RSS) when the store is empty.
 */
export async function ensureLiveTopics(): Promise<any[]> {
  const existing = store.getTopics();
  if (existing.length > 0) return existing;
  try {
    const res = await fetch("/api/research?action=run", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.topics) && data.topics.length > 0) {
        store.saveTopics(data.topics);
        return data.topics;
      }
    }
  } catch {
    /* offline — caller deals with an empty list */
  }
  return [];
}

// --------------------------- draft generation ----------------------------

export function generateDemoDrafts(topic: string) {
  const approaches = [
    {
      approach: "educational",
      reasoning: "Educational angle: explains the topic in plain language and ends with an open question.",
      score: 90,
      body: `Let's break down: ${topic}

I've been reading about this for a class project, so here's my take as a learner — not an expert.

Three things I noticed:
1. The headline number is only half the story — adoption and economics matter more.
2. The practical impact shows up in jobs and workflows before it shows up in news cycles.
3. There's still a lot I don't understand, and I'm okay saying that.

My question for anyone working in this space: what's the part that's most misunderstood right now?

#LearningInPublic #FinTech #Technology`,
    },
    {
      approach: "student_learning",
      reasoning: "Student-learning angle: shares genuine curiosity and asks for correction from practitioners.",
      score: 87,
      body: `New week, new rabbit hole: ${topic}

Coming from a CSE + MBA background, I see two layers here:
• The technology underneath
• The business and incentive structure on top

What I'm still trying to figure out: for someone early in their career, is this a skill signal or just noise?

If you've worked on this, I'd genuinely appreciate a reality check — what am I getting wrong?

#StudentLearning #Careers #BuildingInPublic`,
    },
    {
      approach: "contrarian",
      reasoning: "Contrarian angle: pushes back on the dominant narrative while staying honest about being early.",
      score: 84,
      body: `Everyone's excited about ${topic}. I might be wrong, but here's what I don't see being discussed:

The practical impact for people like me — students early in the journey — is still unclear.

Not saying it doesn't matter. Just saying the headline oversimplifies the story, and the incentives behind the headline deserve a second look.

What's your read? Signal or noise?

#HotTake #Technology #FinTech`,
    },
  ];

  return approaches.map((a) => ({
    id: uid(),
    title: `${topic} — ${a.approach.replace(/_/g, " ")} take`,
    body: a.body,
    hashtags: ["#LearningInPublic", "#FinTech", "#Technology"],
    approach: a.approach,
    reasoning: a.reasoning,
    profile_fit_score: a.score,
    status: "draft",
    version: 1,
    created_at: new Date().toISOString(),
  }));
}

// ------------------------------- API router ------------------------------

type ApiResult = { status: number; data: any };

async function handle(url: URL, method: string, body: any): Promise<ApiResult> {
  const path = url.pathname;
  // Action may arrive as a query param (GET) or inside the JSON body (POST).
  const action = url.searchParams.get("action") || body?.action || null;

  // ---- research ----
  // Only the local (offline) fallback reaches here: live runs are passed
  // through to the server route by demoFetch.
  if (path === "/api/research" && method === "GET") {
    if (action === "run") {
      const topics = await ensureLiveTopics();
      return {
        status: 200,
        data: {
          topics,
          live: topics.length > 0,
          offline: topics.length === 0,
          demoMode: true,
        },
      };
    }
    return { status: 200, data: { topics: store.getTopics(), demoMode: true } };
  }

  // ---- drafts ----
  if (path === "/api/drafts") {
    if (method === "GET" && action === "list") {
      const drafts = store
        .getDrafts()
        .slice()
        .sort((a: any, b: any) => (a.created_at < b.created_at ? 1 : -1));
      return { status: 200, data: { drafts } };
    }
    if (method === "POST" && action === "generate") {
      const topic = body?.topic;
      if (!topic) return { status: 400, data: { error: "Topic required" } };
      const created = generateDemoDrafts(String(topic));
      store.saveDrafts([...created, ...store.getDrafts()]);
      return { status: 200, data: { drafts: created, demoMode: true } };
    }
    if (method === "PATCH") {
      const drafts = store.getDrafts();
      const idx = drafts.findIndex((d: any) => d.id === body?.id);
      if (idx === -1) return { status: 404, data: { error: "Draft not found" } };
      const next = { ...drafts[idx] };
      if (body.body !== undefined) next.body = body.body;
      if (body.hashtags !== undefined) next.hashtags = body.hashtags;
      if (body.status !== undefined) next.status = body.status;
      if (body.image_url !== undefined) next.image_url = body.image_url;
      next.version = (next.version || 1) + 1;
      drafts[idx] = next;
      store.saveDrafts(drafts);
      return { status: 200, data: { ok: true, draft: next } };
    }
  }

  // ---- calendar / queue (shared scheduled_posts collection) ----
  if (path === "/api/calendar") {
    if (method === "GET" && action === "list") {
      const posts = store
        .getScheduled()
        .slice()
        .sort((a: any, b: any) => (a.publish_at > b.publish_at ? 1 : -1));
      return { status: 200, data: { posts, demoMode: true } };
    }
    if (method === "DELETE") {
      const id = url.searchParams.get("id") || body?.id;
      if (!id) return { status: 400, data: { error: "id required" } };
      const all = store.getScheduled();
      const row = all.find((r: any) => r.id === id);
      if (!row) return { status: 404, data: { error: "Scheduled post not found" } };
      store.saveScheduled(all.filter((r: any) => r.id !== id));
      if (row.post_draft_id) {
        const drafts = store.getDrafts();
        const i = drafts.findIndex((d: any) => d.id === row.post_draft_id);
        if (i >= 0 && drafts[i].status === "scheduled") {
          drafts[i] = { ...drafts[i], status: "approved" };
          store.saveDrafts(drafts);
        }
      }
      return { status: 200, data: { ok: true } };
    }
    if (method === "POST") {
      const draft = store.getDrafts().find((d: any) => d.id === body?.draftId);
      const row = {
        id: uid(),
        post_draft_id: body?.draftId ?? null,
        publish_at: body?.publishAt ?? istIso(1, 9),
        status: "scheduled",
        // Full body (no 140-char preview) so queue/published/analytics all
        // see the real text.
        body: body?.body || draft?.body || null,
        pillar: body?.pillar || draft?.pillar || null,
        provider: "manual",
        retry_count: 0,
        last_error: null,
      };
      store.saveScheduled([...store.getScheduled(), row]);
      if (draft) {
        const drafts = store.getDrafts();
        const i = drafts.findIndex((d: any) => d.id === draft.id);
        drafts[i] = { ...drafts[i], status: "scheduled" };
        store.saveDrafts(drafts);
      }
      return { status: 200, data: { ok: true, post: row } };
    }
  }

  if (path === "/api/queue") {
    if (method === "GET" && action === "list") {
      const items = store
        .getScheduled()
        .slice()
        .sort((a: any, b: any) => (a.publish_at > b.publish_at ? 1 : -1));
      return { status: 200, data: { items, demoMode: true } };
    }
    if (method === "POST" && action === "retry") {
      const rows = store.getScheduled();
      const i = rows.findIndex((r: any) => r.id === body?.id);
      if (i === -1) return { status: 404, data: { error: "Queue item not found" } };
      rows[i] = {
        ...rows[i],
        status: "scheduled",
        retry_count: (rows[i].retry_count || 0) + 1,
        last_error: null,
      };
      store.saveScheduled(rows);
      return { status: 200, data: { ok: true } };
    }
    if (method === "POST" && action === "cancel") {
      const rows = store.getScheduled();
      const i = rows.findIndex((r: any) => r.id === body?.id);
      if (i === -1) return { status: 404, data: { error: "Queue item not found" } };
      rows[i] = { ...rows[i], status: "cancelled" };
      store.saveScheduled(rows);
      return { status: 200, data: { ok: true } };
    }
    // Manual publishing mode: the user posts on LinkedIn themselves, then
    // confirms here. Moves the item into the Published Posts log so every
    // screen (published, analytics, overview) reflects it.
    if (method === "POST" && action === "markPublished") {
      const rows = store.getScheduled();
      const i = rows.findIndex((r: any) => r.id === body?.id);
      if (i === -1) return { status: 404, data: { error: "Queue item not found" } };
      const row = rows[i];
      rows[i] = { ...row, status: "published", last_error: null };
      store.saveScheduled(rows);

      store.savePublished([
        {
          id: uid(),
          body: row.body || "",
          linkedin_url: null,
          linkedin_post_id: null,
          status: "published",
          published_at: new Date().toISOString(),
          pillar: row.pillar || null,
          approach:
            store.getDrafts().find((d: any) => d.id === row.post_draft_id)?.approach || null,
        },
        ...store.getPublished(),
      ]);

      if (row.post_draft_id) {
        const drafts = store.getDrafts();
        const di = drafts.findIndex((d: any) => d.id === row.post_draft_id);
        if (di !== -1) {
          drafts[di] = { ...drafts[di], status: "published" };
          store.saveDrafts(drafts);
        }
      }
      return { status: 200, data: { ok: true } };
    }
    if (method === "POST" && action === "process") {
      return { status: 200, data: { processed: 0, demoMode: true } };
    }
    // Automatic publishing requires the real LinkedIn integration.
    if (method === "POST" && action === "publishNow") {
      return {
        status: 409,
        data: {
          error:
            "Demo mode: connect LinkedIn (LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET on the server) to publish automatically. You can still mark posts as published manually.",
        },
      };
    }
  }

  // ---- published ----
  if (path === "/api/published" && method === "GET") {
    const posts = store
      .getPublished()
      .slice()
      .sort((a: any, b: any) => (a.published_at < b.published_at ? 1 : -1));
    return { status: 200, data: { posts, demoMode: true } };
  }

  // ---- analytics ----
  // LinkedIn engagement metrics are only available through the official
  // LinkedIn API (requires an approved integration). Until then we report
  // zeros plus what we genuinely know locally: your own publishing log.
  if (path === "/api/analytics" && method === "GET") {
    // Overall account statistics: demo mode has no server-side LinkedIn
    // token, so lifetime followers/totals are honestly unavailable — we
    // report the connection as off and only what the local log knows.
    if (action === "account") {
      const publishedDemo = store.getPublished();
      return {
        status: 200,
        data: {
          demoMode: true,
          configured: false,
          connected: false,
          tokenExpired: false,
          scopes: [],
          publishEnabled: false,
          statsEnabled: false,
          profileAnalyticsEnabled: false,
          profile: { name: null, picture: null, email: null },
          accountId: null,
          account: null,
          accountFetchedAt: null,
          accountStale: false,
          studio: {
            postsPublished: publishedDemo.length,
            impressions: 0,
            reactions: 0,
            comments: 0,
            reposts: 0,
            engagementRate: 0,
          },
          reason: "demo_mode",
        },
      };
    }

    const published = store.getPublished();
    const pillars = store.getPillars();

    const byPillar = pillars.map((p: any) => ({
      name: p.name,
      value: published.filter((x: any) => x.pillar === p.name).length,
    }));

    const timeSeries = Array.from({ length: 14 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (13 - i));
      return {
        date: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        impressions: 0,
      };
    });

    // Data-derived guidance from this browser's real publishing log —
    // the AI-generated list arrives separately via POST ?action=recommend.
    const publishedCount = published.length;
    const activePillars = byPillar
      .filter((p: any) => p.value > 0)
      .sort((a: any, b: any) => b.value - a.value);
    const derivedRecommendations = [
      publishedCount === 0
        ? "No posts published from this app yet — schedule your first Tue/Wed/Fri slot to start generating real performance data."
        : `You've published ${publishedCount} post(s) from this app — keep the Tue/Wed/Fri IST cadence for 2-3 weeks before optimising anything else.`,
      "LinkedIn metrics require an approved LinkedIn integration — connect one in Integrations to replace these zeros with real numbers.",
      activePillars.length
        ? `Strongest pillar so far: ${activePillars[0].name} (${activePillars[0].value} post${activePillars[0].value > 1 ? "s" : ""}) — keep it in rotation while the others build.`
        : "No pillar mix yet — generate from Discover so posts map to your content pillars.",
      "Question-led hooks earn more replies than statements — close each post with one genuine question.",
    ];

    return {
      status: 200,
      data: {
        demoMode: true,
        metrics: {
          postsPublished: publishedCount,
          impressions: 0,
          reactions: 0,
          comments: 0,
          reposts: 0,
          engagementRate: 0,
          followers: 0,
          byPillar,
          timeSeries,
          dataUnavailable: true,
          recommendations: derivedRecommendations,
        },
      },
    };
  }

  // AI recommendations: passed through to the live endpoint by demoFetch
  // (wantsLive); this local branch is the offline fallback.
  if (path === "/api/analytics" && method === "POST" && action === "recommend") {
    const published = store.getPublished();
    const pillars = store.getPillars();
    const byPillar = pillars.map((p: any) => ({
      name: p.name,
      value: published.filter((x: any) => x.pillar === p.name).length,
    }));
    const active = byPillar.filter((p: any) => p.value > 0).sort((a: any, b: any) => b.value - a.value);
    return {
      status: 200,
      data: {
        recommendations: [
          published.length === 0
            ? "No posts published from this app yet — schedule your first Tue/Wed/Fri slot to start generating real performance data."
            : `You've published ${published.length} post(s) from this app — keep the Tue/Wed/Fri IST cadence for 2-3 weeks before optimising anything else.`,
          active.length
            ? `Strongest pillar so far: ${active[0].name} (${active[0].value} post${active[0].value > 1 ? "s" : ""}) — keep it in rotation while the others build.`
            : "No pillar mix yet — generate from Discover so posts map to your content pillars.",
          "LinkedIn metrics aren't connected yet, so judge hooks by the replies you actually get — question-led hooks tend to earn more.",
          "Next experiment: alternate question-led and contrarian hooks on the same pillar for two weeks, then compare reply quality.",
        ],
      },
    };
  }

  // ---- brand ----
  if (path === "/api/brand") {
    if (method === "GET" && action === "pillars") {
      return { status: 200, data: { pillars: store.getPillars() } };
    }
    if (method === "GET" && action === "profile") {
      return { status: 200, data: { profile: store.getProfile() } };
    }
    if (method === "POST" && body?.action === "saveProfile") {
      store.saveProfile({ ...store.getProfile(), ...(body.profile || {}) });
      return { status: 200, data: { ok: true } };
    }
    if (method === "POST" && body?.action === "savePillars") {
      store.savePillars(body.pillars || []);
      return { status: 200, data: { ok: true } };
    }
  }

  // ---- settings ----
  if (path === "/api/settings") {
    if (method === "GET" && action === "get") {
      return { status: 200, data: { prefs: store.getPrefs() } };
    }
    if (method === "POST") {
      store.savePrefs({ ...store.getPrefs(), ...(body || {}) });
      return { status: 200, data: { ok: true } };
    }
  }

  // ---- integrations ----
  if (path === "/api/integrations/linkedin") {
    if (method === "GET" && action === "status") {
      return {
        status: 200,
        data: {
          configured: false,
          tokenExpired: false,
          tokenExpiresAt: null,
          daysUntilExpiry: null,
          connectedAt: null,
          scopes: [],
          publishEnabled: false,
          statsEnabled: false,
          profileAnalyticsEnabled: false,
          accountId: null,
          profile: { name: null, picture: null, email: null },
          redirectUri: "/api/integrations/linkedin/callback",
          ...store.getLinkedIn(),
          demoMode: true,
        },
      };
    }
    if (method === "GET" && action === "connect") {
      return {
        status: 200,
        data: {
          error:
            "Demo mode: LinkedIn OAuth needs LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET (server-side). Add them in Vercel → Settings → Environment Variables, then redeploy to connect.",
        },
      };
    }
    if (method === "DELETE") {
      store.saveLinkedIn({ connected: false });
      return { status: 200, data: { ok: true } };
    }
  }

  // ---- ideas ----
  if (path === "/api/ideas") {
    if (method === "GET" && action === "list") {
      // Ideas are computed from live research topics on every read —
      // never seeded. `quick=1` skips the live-research bootstrap (used by
      // the topbar search where latency matters more than completeness).
      let topics = store.getTopics();
      if (topics.length === 0 && !url.searchParams.get("quick")) {
        topics = await ensureLiveTopics();
      }
      const computed = ideasFromTopics(topics, store.getPillars());
      const ideas = mergeIdeas(computed, store.getIdeas());
      store.saveIdeas(ideas);
      return {
        status: 200,
        data: { ideas, live: topics.length > 0, demoMode: true },
      };
    }
    if (method === "PATCH") {
      const ideas = store.getIdeas();
      const i = ideas.findIndex((x: any) => x.id === body?.id);
      if (i === -1) return { status: 404, data: { error: "Idea not found" } };
      ideas[i] = { ...ideas[i], ...(body || {}) };
      store.saveIdeas(ideas);
      return { status: 200, data: { ok: true } };
    }
    if (method === "POST") {
      const idea = {
        id: uid(),
        title: body?.title || "New idea",
        approach: body?.approach || "educational",
        pillar: body?.pillar || null,
        hook: body?.hook || null,
        central_idea: body?.central_idea || null,
        status: "candidate",
        profile_fit_score: body?.profile_fit_score ?? 80,
        source_topic: null,
        created_at: new Date().toISOString(),
      };
      store.saveIdeas([idea, ...store.getIdeas()]);
      return { status: 200, data: { ok: true, idea } };
    }
  }

  return { status: 404, data: { error: `Unknown endpoint: ${method} ${path}` } };
}

export async function demoApi(rawUrl: string, init?: RequestInit): Promise<Response> {
  const method = (init?.method || "GET").toUpperCase();
  let body: any = null;
  if (init?.body) {
    try {
      body = JSON.parse(String(init.body));
    } catch {
      body = null;
    }
  }

  let url: URL;
  try {
    url = new URL(rawUrl, "http://demo.local");
  } catch {
    url = new URL("http://demo.local/");
  }

  const { status, data } = await handle(url, method, body);
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
