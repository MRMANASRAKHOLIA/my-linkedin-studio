import { demoApi, store, saveGeneratedDrafts } from "./store";

// When Supabase is not configured, most /api calls are served locally from
// the demo backend (localStorage). Three endpoints are different: they need
// real-time data or server-side secrets, so they are passed through to the
// actual API route:
//
//   • GET  /api/research?action=run     → live Google News RSS headlines
//   • POST /api/drafts?action=generate  → AI generation (Gemini free tier)
//   • POST /api/analytics?action=recommend → AI weekly recommendations
//
// The results are then persisted into localStorage so every other screen
// reads the same data. Everything else stays fully local and offline-safe.
const DEMO_MODE = !process.env.NEXT_PUBLIC_SUPABASE_URL;

function urlString(input: RequestInfo | URL): string {
  return typeof input === "string"
    ? input
    : input instanceof URL
      ? input.toString()
      : input.url;
}

/** Enrich the live research request with the user's pillars + keywords. */
function researchUrlWithProfile(): string {
  const pillars = store
    .getPillars()
    .map((p) => `${p.name}:${p.weight}`)
    .join("|");
  const profile = store.getProfile() as any;
  const keywords = [
    ...(profile.technical_interests || []),
    ...(profile.career_interests || []),
    ...(profile.topics_like || []),
  ].join("|");
  return `/api/research?action=run&pillars=${encodeURIComponent(
    pillars
  )}&keywords=${encodeURIComponent(keywords)}`;
}

/** Enrich a draft-generation request with matching research context. */
function enrichDraftBody(parsed: URL, init?: RequestInit): { url: string; init: RequestInit } {
  let body: any = null;
  try {
    body = init?.body ? JSON.parse(String(init.body)) : null;
  } catch {
    body = null;
  }
  if (body?.topic) {
    const topicText = String(body.topic).toLowerCase();
    const match = store
      .getTopics()
      .find((t: any) => t.title && topicText.includes(String(t.title).toLowerCase().slice(0, 40)));
    if (match) {
      body = {
        ...body,
        category: body.category ?? match.category,
        summary: body.summary ?? match.summary,
        why_trending: body.why_trending ?? match.why_trending,
        why_relevant: body.why_relevant ?? match.why_relevant,
        suggested_angle: body.suggested_angle ?? match.suggested_angle,
        evidence: body.evidence ?? match.evidence,
        claim_type: body.claim_type ?? match.claim_type,
      };
    }
  }
  return {
    url: parsed.toString(),
    init: { ...init, body: body ? JSON.stringify(body) : init?.body },
  };
}

export async function demoFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  if (!DEMO_MODE) {
    return fetch(input, init);
  }

  const raw = urlString(input);
  const parsed = new URL(
    raw,
    typeof window !== "undefined" ? window.location.origin : "http://localhost"
  );
  const action = parsed.searchParams.get("action");
  const method = (init?.method || "GET").toUpperCase();
  const path = parsed.pathname;

  const wantsLive =
    (path === "/api/research" && action === "run") ||
    (path === "/api/drafts" && action === "generate" && method === "POST") ||
    (path === "/api/drafts" && action === "image" && method === "POST") ||
    (path === "/api/analytics" && action === "recommend" && method === "POST");

  if (wantsLive) {
    try {
      const target =
        path === "/api/research"
          ? { url: researchUrlWithProfile(), init }
          : enrichDraftBody(parsed, init);

      const res = await fetch(target.url, { ...target.init, cache: "no-store" });
      if (res.ok) {
        const data = await res.json();

        if (path === "/api/research" && Array.isArray(data.topics) && data.topics.length > 0) {
          store.saveTopics(data.topics);
        }

        if (path === "/api/drafts" && Array.isArray(data.drafts) && data.drafts.length > 0) {
          const saved = saveGeneratedDrafts(
            data.drafts.map((d: any) => ({ ...d, engine: data.engine }))
          );
          return new Response(
            JSON.stringify({ ...data, drafts: saved }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        return new Response(JSON.stringify(data), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      // Image generation has no local fallback — surface the server's
      // honest error instead of masking it with a store miss.
      if (path === "/api/drafts" && action === "image") {
        return res;
      }
      console.warn(`Live endpoint ${path} returned ${res.status} — using local store`);
    } catch (e) {
      if (path === "/api/drafts" && action === "image") {
        return new Response(
          JSON.stringify({ error: "Image service unreachable — check your connection and try again." }),
          { status: 502, headers: { "Content-Type": "application/json" } }
        );
      }
      console.warn(`Live endpoint ${path} unreachable — using local store`, e);
    }
  }

  return demoApi(raw, init);
}

export function isDemoMode(): boolean {
  return DEMO_MODE;
}
