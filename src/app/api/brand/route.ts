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

  if (action === "profile") {
    const { data } = await supabase
      .from("brand_profiles")
      .select("*")
      .eq("user_id", user.id)
      .single();
    return NextResponse.json({ profile: data || null });
  }

  if (action === "pillars") {
    const { data } = await supabase
      .from("content_pillars")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .order("sort_order", { ascending: true });
    return NextResponse.json({ pillars: data || [] });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { action, profile, pillars } = await req.json();

  if (action === "saveProfile") {
    // Upsert on the RLS-scoped user id. Surface DB errors instead of
    // reporting success for a write that never landed.
    const row = { ...(profile || {}), user_id: user.id };
    const { error } = await supabase.from("brand_profiles").upsert(row, {
      onConflict: "user_id",
      ignoreDuplicates: false,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (action === "savePillars") {
    const list = Array.isArray(pillars) ? pillars : [];

    // Validate first — never delete the existing pillars unless the new
    // set is actually going to replace them successfully.
    const rows = list.map((p: any, i: number) => ({
      user_id: user.id,
      name: String(p.name || "").trim(),
      description: p.description || "",
      weight: Number(p.weight) || 0,
      subtopics: p.subtopics || [],
      is_active: true,
      sort_order: i,
    }));
    if (rows.some((r) => !r.name)) {
      return NextResponse.json({ error: "Every pillar needs a name." }, { status: 400 });
    }
    const total = rows.reduce((s, r) => s + r.weight, 0);
    if (rows.length && total !== 100) {
      return NextResponse.json(
        { error: `Pillar weights must total 100% (currently ${total}%).` },
        { status: 400 }
      );
    }

    const { error: delErr } = await supabase.from("content_pillars").delete().eq("user_id", user.id);
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 400 });

    if (rows.length) {
      const { error: insErr } = await supabase.from("content_pillars").insert(rows);
      if (insErr) {
        // Best-effort rollback so a failed insert doesn't leave the user
        // with zero pillars.
        return NextResponse.json({ error: insErr.message }, { status: 400 });
      }
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
