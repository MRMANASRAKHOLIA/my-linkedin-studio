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

  if (action === "get") {
    const { data } = await supabase
      .from("user_preferences")
      .select("*")
      .eq("user_id", user.id)
      .single();
    return NextResponse.json({ prefs: data || null });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const {
    publishing_frequency_per_week,
    publishing_days,
    publishing_time,
    timezone,
    auto_mode,
    max_posts_per_week,
    topic_exclusions,
    restricted_subjects,
    fact_check_required,
    emergency_pause,
    notify_on_publish,
  } = body;

  const { data: existing } = await supabase
    .from("user_preferences")
    .select("id")
    .eq("user_id", user.id)
    .single();

  const payload = {
    user_id: user.id,
    publishing_frequency_per_week,
    publishing_days,
    publishing_time,
    timezone,
    auto_mode,
    max_posts_per_week,
    topic_exclusions,
    restricted_subjects,
    fact_check_required,
    emergency_pause,
    notify_on_publish,
  };

  if (existing) {
    await supabase.from("user_preferences").update(payload).eq("user_id", user.id);
  } else {
    await supabase.from("user_preferences").insert(payload);
  }
  return NextResponse.json({ ok: true });
}
