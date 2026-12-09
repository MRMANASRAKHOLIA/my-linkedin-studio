import { createClient } from "@/lib/supabase/server";
import { defaultBrandProfile } from "@/lib/ai/default-brand";

// Default content pillars for new users — mirrors Brand Settings defaults
// and the research engine's DEFAULT_PILLARS.
const DEFAULT_PILLARS = [
  { name: "Technology & AI", weight: 30, sort_order: 1, description: "Software, AI, and the future of tech careers" },
  { name: "FinTech & Quant", weight: 25, sort_order: 2, description: "Payments, markets, regulation and quantitative finance" },
  { name: "Business & Analytics", weight: 20, sort_order: 3, description: "Strategy, product, and data-driven decisions" },
  { name: "Leadership & Building", weight: 15, sort_order: 4, description: "Clubs, teams, and shipping things as a student" },
  { name: "GIFT City", weight: 10, sort_order: 5, description: "Gujarat's IFSC and financial-services hub" },
];

// First-run preferences — Tue/Wed/Fri IST cadence from the strategy doc.
const DEFAULT_PREFS = {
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

/**
 * Seeds a brand-new user with default pillars, the default brand profile and
 * publishing preferences so every screen works immediately after signup.
 * Idempotent and cheap: one count query when the user is already onboarded.
 * Never throws — onboarding problems must not break page renders.
 */
export async function ensureOnboarding(userId: string): Promise<void> {
  try {
    const supabase = await createClient();

    const { count } = await supabase
      .from("content_pillars")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId);

    if (count && count > 0) return; // already onboarded

    const { error: pillarErr } = await supabase.from("content_pillars").insert(
      DEFAULT_PILLARS.map((p) => ({ ...p, user_id: userId, is_active: true, subtopics: [] }))
    );
    if (pillarErr) console.error("onboarding pillars failed:", pillarErr.message);

    const { data: profile } = await supabase
      .from("brand_profiles")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();
    if (!profile) {
      const { id: _id, user_id: _userId, updated_at: _u, created_at: _c, ...row } =
        defaultBrandProfile() as any;
      const { error } = await supabase
        .from("brand_profiles")
        .insert({ ...row, user_id: userId });
      if (error) console.error("onboarding profile failed:", error.message);
    }

    const { data: prefs } = await supabase
      .from("user_preferences")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();
    if (!prefs) {
      const { error } = await supabase
        .from("user_preferences")
        .insert({ ...DEFAULT_PREFS, user_id: userId });
      if (error) console.error("onboarding prefs failed:", error.message);
    }
  } catch (e: any) {
    console.error("onboarding failed:", e?.message || e);
  }
}
