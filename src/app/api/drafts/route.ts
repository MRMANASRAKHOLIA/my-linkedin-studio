import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { aiProvider } from "@/lib/ai/provider";
import { defaultBrandProfile } from "@/lib/ai/default-brand";
import { logEvent } from "@/lib/monitoring";
import {
  buildImagePrompt,
  buildCoverHook,
  generateCoverImage,
  type DraftImageSource,
} from "@/lib/ai/image";
import { savePostImage } from "@/lib/images";
import { isSupabaseConfigured } from "@/lib/demo/config";
import { rateLimit, clientIp, tooManyRequests } from "@/lib/rate-limit";
import type { PostApproach, ResearchTopic } from "@/types";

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
      .from("post_drafts")
      .select("*, post_ideas ( profile_fit_score, pillar_id, approach )")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    // Pillar name resolution so the UI never shows a hardcoded pillar.
    const { data: pillars } = await supabase
      .from("content_pillars")
      .select("id, name")
      .eq("user_id", user.id);
    const pillarName = (id: string | null | undefined) =>
      id ? pillars?.find((p) => p.id === id)?.name || null : null;

    const drafts = (data || []).map((row: any) => ({
      ...row,
      profile_fit_score: row.post_ideas?.profile_fit_score ?? null,
      approach: row.post_ideas?.approach ?? row.approach ?? null,
      pillar: pillarName(row.post_ideas?.pillar_id),
      post_ideas: undefined,
    }));
    return NextResponse.json({ drafts });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const demoMode = !isSupabaseConfigured();

  // Demo mode (no Supabase): allow generation without auth. The API key stays
  // server-side; the client persists the returned drafts in localStorage.
  if (!user && !demoMode) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");

  if (action === "generate") {
    // AI generation calls a paid provider — cap it per user so one session
    // can't burn the budget (8 batches / 10 min ≈ a very generous human pace).
    const genRl = await rateLimit(
      "drafts:generate",
      user?.id || `ip:${clientIp(req)}`,
      8,
      600
    );
    if (!genRl.ok) return tooManyRequests(genRl.retryAfterSeconds);

    const payload = await req.json();
    const topic = payload?.topic;
    if (!topic) return NextResponse.json({ error: "Topic required" }, { status: 400 });

    // Get brand profile (demo mode uses the default student profile)
    let brand: any = null;
    if (!demoMode && user) {
      const { data } = await supabase
        .from("brand_profiles")
        .select("*")
        .eq("user_id", user.id)
        .single();
      brand = data;
    }
    if (!brand) brand = defaultBrandProfile();

    // Enrich the incoming topic string from stored research (mirrors the
    // client-side enrichDraftBody): a bare topic still gets its summary,
    // trending reason, angle and category so generation follows strategy.
    let enrichment: Partial<ResearchTopic> = {};
    let pillarId: string | null = null;
    if (!demoMode && user) {
      const [{ data: topics }, { data: pillars }] = await Promise.all([
        supabase
          .from("research_topics")
          .select("*")
          .eq("user_id", user.id)
          .order("composite_score", { ascending: false })
          .limit(60),
        supabase.from("content_pillars").select("id, name").eq("user_id", user.id),
      ]);

      const needle = String(topic).toLowerCase();
      const match = (topics || []).find((t: any) => {
        const title = String(t.title || "").toLowerCase();
        return title.length > 10 && (needle.includes(title.slice(0, 40)) || title.includes(needle.slice(0, 40)));
      });
      if (match) {
        enrichment = {
          category: payload?.category ?? match.category,
          summary: payload?.summary ?? match.summary,
          why_trending: payload?.why_trending ?? match.why_trending,
          why_relevant: payload?.why_relevant ?? match.why_relevant,
          suggested_angle: payload?.suggested_angle ?? match.suggested_angle,
          evidence: payload?.evidence ?? match.evidence,
          claim_type: payload?.claim_type ?? match.claim_type,
        };
      } else if (payload?.category) {
        enrichment = { category: payload.category };
      }

      // Resolve pillar name → id (category values ARE pillar names).
      let categoryName = String(enrichment.category || payload?.category || "")
        .trim()
        .toLowerCase();
      if (!categoryName) {
        // Bare topic typed into the Writer with no research match: infer the
        // pillar from name-token overlap so every draft still lands in a
        // pillar for the calendar and the analytics by-pillar breakdown.
        const tokens = new Set(
          String(topic)
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter(Boolean)
        );
        let best: { name: string; score: number } | null = null;
        for (const p of pillars || []) {
          const nameTokens = String(p.name || "")
            .toLowerCase()
            .split(/[^a-z0-9]+/)
            .filter((w) => w && w !== "&");
          const score = nameTokens.filter((w) => tokens.has(w)).length;
          if (score > 0 && (!best || score > best.score)) {
            best = { name: p.name, score };
          }
        }
        if (best) {
          enrichment.category = best.name;
          categoryName = best.name.toLowerCase();
        }
      }
      if (categoryName) {
        pillarId = pillars?.find((p) => p.name.trim().toLowerCase() === categoryName)?.id || null;
      }
    }

    const topicRow: ResearchTopic = {
      id: crypto.randomUUID(),
      user_id: user?.id || "demo-user",
      source_reference_id: null,
      title: topic,
      category: enrichment.category ?? payload?.category ?? null,
      summary: enrichment.summary ?? payload?.summary ?? topic,
      why_trending: enrichment.why_trending ?? payload?.why_trending ?? "User-provided topic",
      why_relevant: enrichment.why_relevant ?? payload?.why_relevant ?? null,
      suggested_angle: enrichment.suggested_angle ?? payload?.suggested_angle ?? null,
      evidence: enrichment.evidence ?? payload?.evidence ?? {},
      trend_score: 70,
      profile_relevance_score: 80,
      freshness_score: 100,
      composite_score: 85,
      claim_type: enrichment.claim_type ?? payload?.claim_type ?? "reported_claim",
      is_rejected: false,
      rejection_reason: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { drafts, engine } = await aiProvider.generateDraftsDetailed(topicRow, brand, 3);

    const saved: any[] = [];
    if (!demoMode && user) {
      for (const d of drafts) {
        const fitScore =
          typeof d.fit_score === "number" && Number.isFinite(d.fit_score)
            ? Math.max(0, Math.min(100, Math.round(d.fit_score)))
            : null;

        const { data: idea, error: ideaErr } = await supabase
          .from("post_ideas")
          .insert({
            user_id: user.id,
            title: d.title,
            approach: d.approach as PostApproach,
            pillar_id: pillarId,
            hook: null,
            central_idea: d.reasoning || null,
            status: "selected",
            profile_fit_score: fitScore ?? 75,
          })
          .select()
          .single();
        if (ideaErr) {
          await logEvent({
            category: "db",
            event: "drafts.idea_link_failed",
            route: "/api/drafts",
            detail: ideaErr.message,
          });
        }

        const { data: draft, error: draftErr } = await supabase
          .from("post_drafts")
          .insert({
            user_id: user.id,
            post_idea_id: idea?.id ?? null,
            title: d.title,
            body: d.body,
            hashtags: d.hashtags,
            reasoning: d.reasoning,
            status: "draft",
            is_ai_generated: true,
          })
          .select()
          .single();
        if (draftErr) {
          await logEvent({
            category: "db",
            event: "drafts.insert_failed",
            route: "/api/drafts",
            detail: draftErr.message,
          });
          return NextResponse.json(
            { error: `Failed to save draft: ${draftErr.message}` },
            { status: 400 }
          );
        }

        saved.push({
          ...d,
          id: draft.id,
          fit_score: fitScore,
          profile_fit_score: fitScore,
          pillar: topicRow.category || null,
          status: "draft",
          version: 1,
        });
      }
    } else {
      // Demo mode: return drafts for the client to persist locally.
      for (const d of drafts) {
        const fitScore =
          typeof d.fit_score === "number" && Number.isFinite(d.fit_score)
            ? Math.max(0, Math.min(100, Math.round(d.fit_score)))
            : null;
        saved.push({
          ...d,
          fit_score: fitScore,
          profile_fit_score: fitScore,
          pillar: topicRow.category || null,
          status: "draft",
          version: 1,
        });
      }
    }

    return NextResponse.json({ drafts: saved, engine, demoMode });
  }

  // Generate an AI cover image for a draft from the draft's own content
  // (free APIs: Pollinations primary, Gemini fallback). Real mode saves to
  // storage + the draft row; demo mode has no storage, so the raw image
  // goes back for the client to shrink and persist locally.
  if (action === "image") {
    // Image generation hits external providers — cap per user.
    const imgRl = await rateLimit(
      "drafts:image",
      user?.id || `ip:${clientIp(req)}`,
      15,
      600
    );
    if (!imgRl.ok) return tooManyRequests(imgRl.retryAfterSeconds);

    const payload = await req.json().catch(() => ({}));
    const id = payload?.id;
    if (!id) return NextResponse.json({ error: "Draft id required" }, { status: 400 });

    let source: DraftImageSource | null = null;

    if (!demoMode && user) {
      // Real mode: read the authoritative text from the DB (ownership is
      // enforced by RLS + the explicit user_id filter).
      const { data: draft, error } = await supabase
        .from("post_drafts")
        .select("id, title, body, hashtags, post_ideas ( pillar_id )")
        .eq("id", id)
        .eq("user_id", user.id)
        .single();
      if (error || !draft) {
        return NextResponse.json({ error: "Draft not found" }, { status: 404 });
      }
      if (!String(draft.body || "").trim()) {
        return NextResponse.json(
          { error: "This draft has no text to build an image from." },
          { status: 400 }
        );
      }
      let pillar: string | null = null;
      const pillarId = (draft as any).post_ideas?.pillar_id;
      if (pillarId) {
        const { data: p } = await supabase
          .from("content_pillars")
          .select("name")
          .eq("id", pillarId)
          .eq("user_id", user.id)
          .single();
        pillar = p?.name || null;
      }
      source = {
        title: draft.title,
        body: draft.body,
        hashtags: draft.hashtags,
        pillar,
      };
    } else if (demoMode) {
      // Demo mode: drafts live in localStorage — the client sends the text.
      if (!String(payload?.body || "").trim()) {
        return NextResponse.json(
          { error: "This draft has no text to build an image from." },
          { status: 400 }
        );
      }
      source = {
        title: payload?.title,
        body: String(payload.body),
        hashtags: payload?.hashtags,
        pillar: payload?.pillar,
      };
    } else {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const prompt = buildImagePrompt(source);
    // Background + hook headline in parallel — the hook is AI-written text
    // (never fails the request: null falls back to the title client-side).
    const [image, headline] = await Promise.all([
      generateCoverImage(prompt),
      buildCoverHook(source),
    ]);
    if (!image) {
      return NextResponse.json(
        { error: "The image service didn't return an image. Try again in a moment." },
        { status: 502 }
      );
    }

    // The raw background comes back as a data: URL for the client to draw
    // the headline overlay on (canvas cannot read cross-origin storage URLs
    // without tainting). The composed cover is saved by action=upload — one
    // storage write of the final image instead of two.
    const background = `data:${image.mimeType};base64,${image.base64}`;

    if (!demoMode && user) {
      const { error } = await supabase
        .from("post_drafts")
        .update({ image_prompt: prompt.slice(0, 1000) })
        .eq("id", id)
        .eq("user_id", user.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
      return NextResponse.json({ background, headline });
    }

    return NextResponse.json({ background, headline, demo: true });
  }

  // Save the client-composed cover (background + headline overlay) to
  // storage and attach it to the draft. Real mode only — demo mode has no
  // storage bucket and persists data: URLs through PATCH instead.
  if (action === "upload") {
    if (demoMode || !user) {
      return NextResponse.json({ error: "Not available in demo mode" }, { status: 400 });
    }
    const payload = await req.json().catch(() => ({}));
    const id = payload?.id;
    const image = String(payload?.image || "");
    if (!id) return NextResponse.json({ error: "Draft id required" }, { status: 400 });
    const m = image.match(/^data:([^;,]+);base64,([\s\S]+)$/);
    if (!m) {
      return NextResponse.json({ error: "Composed image data required" }, { status: 400 });
    }
    const url = await savePostImage(user.id, String(id), m[2], m[1]);
    if (!url) {
      await logEvent({
        category: "db",
        event: "drafts.image_save_failed",
        route: "/api/drafts",
        status: 500,
        detail: "savePostImage returned no URL",
      });
      return NextResponse.json({ error: "Saving the composed image failed." }, { status: 500 });
    }
    const { error } = await supabase
      .from("post_drafts")
      .update({ image_url: url })
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ image_url: url });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

export async function PATCH(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, body, hashtags, status, image_url } = await req.json();
  if (!id) return NextResponse.json({ error: "Draft id required" }, { status: 400 });

  const update: any = {};
  if (body !== undefined) update.body = body;
  if (hashtags !== undefined) update.hashtags = hashtags;
  // Cover image: a URL sets/replaces it, null removes it (string | null).
  if (image_url !== undefined) update.image_url = image_url;
  if (status !== undefined) {
    update.status = status;
    if (status === "approved") update.approved_at = new Date().toISOString();
  }

  const { error } = await supabase
    .from("post_drafts")
    .update(update)
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
