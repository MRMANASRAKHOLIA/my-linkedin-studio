import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ideasFromTopics, mergeIdeas } from "@/lib/ideas/compute";
import { runResearch } from "@/lib/research/engine";
import { logEvent } from "@/lib/monitoring";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (action === "list") {
    // 1. Load live research topics (bootstrap live research on first use,
    //    unless the caller asked for a quick read).
    let { data: topics } = await supabase
      .from("research_topics")
      .select("*")
      .eq("user_id", user.id)
      .order("composite_score", { ascending: false });

    if ((!topics || topics.length === 0) && searchParams.get("quick") !== "1") {
      try {
        await runResearch(user.id);
        const retry = await supabase
          .from("research_topics")
          .select("*")
          .eq("user_id", user.id)
          .order("composite_score", { ascending: false });
        topics = retry.data;
      } catch (e: any) {
        await logEvent({
          category: "system",
          event: "research.bootstrap_failed",
          route: "/api/ideas",
          detail: e?.message || String(e),
        });
      }
    }

    const { data: pillars } = await supabase
      .from("content_pillars")
      .select("id, name, weight")
      .eq("user_id", user.id)
      .order("sort_order", { ascending: true });

    // 2. Load stored ideas and map them onto the deterministic ids the
    //    compute layer uses (hash of source topic title), so user decisions
    //    (selected/rejected) survive recomputes.
    const { data: storedRows } = await supabase
      .from("post_ideas")
      .select("*")
      .eq("user_id", user.id);

    const stored = (storedRows || []).map((row: any) => ({
      ...row,
      id: row.dedupe_key || row.id,
    }));

    // 3. Compute + merge (fresh text wins, decisions survive).
    const computed = ideasFromTopics(topics || [], pillars || []);
    const merged = mergeIdeas(computed, stored);

    // 4. Persist: upsert computed ideas by (user_id, dedupe_key), map the
    //    deterministic ids back to uuids for the client.
    const idByKey = new Map<string, string>();
    for (const row of storedRows || []) {
      if (row.dedupe_key) idByKey.set(row.dedupe_key, row.id);
    }

    const pillarByName = new Map(
      (pillars || []).map((p) => [p.name.trim().toLowerCase(), p.id])
    );
    const topicByTitle = new Map(
      (topics || []).map((t) => [String(t.title || "").trim().toLowerCase(), t.id])
    );

    for (const idea of merged) {
      const key = typeof idea.id === "string" && idea.id.startsWith("idea-") ? idea.id : null;
      if (!key) continue; // user-created idea (uuid) already stored as-is

      // Prefer the freshly resolved name/id; fall back to what the stored row
      // already had (decided rows carry pillar_id/research_topic_id but no
      // pillar name — never wipe them with nulls).
      const pillarName = String(idea.pillar || "").trim().toLowerCase();
      const pillarId = pillarName
        ? pillarByName.get(pillarName) || idea.pillar_id || null
        : idea.pillar_id || null;
      const researchTopicId =
        idea.research_topic_id ||
        topicByTitle.get(String(idea.source_topic || "").trim().toLowerCase()) ||
        null;

      const { data: upserted, error } = await supabase
        .from("post_ideas")
        .upsert(
          {
            user_id: user.id,
            dedupe_key: key,
            title: idea.title,
            approach: idea.approach,
            pillar_id: pillarId,
            hook: idea.hook,
            central_idea: idea.central_idea,
            status: idea.status,
            profile_fit_score: idea.profile_fit_score,
            research_topic_id: researchTopicId,
          },
          { onConflict: "user_id,dedupe_key" }
        )
        .select("id")
        .single();

      if (error) {
        await logEvent({
          category: "db",
          event: "ideas.upsert_failed",
          route: "/api/ideas",
          detail: error.message,
        });
      } else if (upserted) {
        idByKey.set(key, upserted.id);
      }
    }

    // 5. Respond with uuid ids + resolved pillar names.
    const ideas = merged.map((idea) => {
      const key = typeof idea.id === "string" && idea.id.startsWith("idea-") ? idea.id : null;
      const id = key ? idByKey.get(key) || key : idea.id;
      const storedRow = key ? storedRows?.find((r) => r.dedupe_key === key) : null;
      const pillarId = storedRow?.pillar_id || null;
      const pillarName = pillarId
        ? pillars?.find((p) => p.id === pillarId)?.name || null
        : idea.pillar || null;
      return {
        id,
        title: idea.title ?? null,
        approach: idea.approach ?? null,
        pillar: pillarName,
        hook: idea.hook ?? null,
        central_idea: idea.central_idea ?? null,
        status: idea.status || "candidate",
        profile_fit_score: idea.profile_fit_score ?? 0,
        source_topic: idea.source_topic ?? null,
        created_at: idea.created_at || new Date().toISOString(),
      };
    });

    return NextResponse.json({ ideas, live: (topics || []).length > 0 });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

export async function PATCH(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, status, ...rest } = await req.json();
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  // Strip non-column fields the client may send (e.g. pillar name).
  delete rest.pillar;
  delete rest.source_topic;
  delete rest.created_at;
  delete rest.content_pillars;

  const patch: Record<string, unknown> = {};
  if (status) patch.status = status;
  Object.assign(patch, rest);

  // The client may hold either a uuid or a deterministic idea- key.
  let targetId = id;
  if (typeof id === "string" && id.startsWith("idea-")) {
    const { data: row } = await supabase
      .from("post_ideas")
      .select("id")
      .eq("user_id", user.id)
      .eq("dedupe_key", id)
      .maybeSingle();
    if (!row) return NextResponse.json({ error: "Idea not found" }, { status: 404 });
    targetId = row.id;
  }

  const { error } = await supabase
    .from("post_ideas")
    .update(patch)
    .eq("id", targetId)
    .eq("user_id", user.id);

  if (error) {
    await logEvent({
      category: "db",
      event: "ideas.update_failed",
      route: "/api/ideas",
      status: 500,
      detail: error.message,
    });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();

  // Resolve pillar name → id if the client sent a name.
  let pillarId: string | null = body?.pillar_id || null;
  if (!pillarId && body?.pillar) {
    const { data: pillars } = await supabase
      .from("content_pillars")
      .select("id, name")
      .eq("user_id", user.id);
    pillarId =
      pillars?.find(
        (p) => p.name.trim().toLowerCase() === String(body.pillar).trim().toLowerCase()
      )?.id || null;
  }

  const { data, error } = await supabase
    .from("post_ideas")
    .insert({
      title: body?.title || "New idea",
      approach: body?.approach || "educational",
      pillar_id: pillarId,
      hook: body?.hook || null,
      central_idea: body?.central_idea || null,
      status: "candidate",
      profile_fit_score: body?.profile_fit_score ?? 75,
      user_id: user.id,
    })
    .select()
    .single();

  if (error) {
    await logEvent({
      category: "db",
      event: "ideas.create_failed",
      route: "/api/ideas",
      status: 500,
      detail: error.message,
    });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, idea: data });
}
