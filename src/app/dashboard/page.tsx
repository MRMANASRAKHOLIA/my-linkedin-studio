import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/demo/config";
import { runResearch } from "@/lib/research/engine";
import { processDuePosts } from "@/lib/queue";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { OverviewView } from "@/components/dashboard/overview-view";
import { DemoOverview } from "@/components/dashboard/demo-overview";

// Keep the overview dynamic so dates (this week / upcoming) stay fresh.
export const dynamic = "force-dynamic";

type DraftRow = { status: string; created_at: string };
type ScheduledRow = { status: string; publish_at: string };
type TopicRow = {
  title?: string;
  composite_score: number | null;
  created_at: string;
  is_rejected: boolean;
};
type Pillar = { name: string; weight: number };

/** One Tue/Wed/Fri slot of the current IST week. */
type StreakSlot = { label: string; done: boolean; future: boolean };
type StreakInfo = {
  /** Consecutive ISO weeks (Mon-start, IST) with at least one published post. */
  weeks: number;
  slots: StreakSlot[];
};

/**
 * Publishing streak in IST wall-clock (the app schedules in IST).
 * A week counts if ANY post was published in it; the current week is a
 * grace week — it only breaks the streak once a full week passes empty.
 * Slots show this week's Tue/Wed/Fri cadence (done / missed / upcoming).
 */
function computeStreak(publishedAts: string[]): StreakInfo {
  const IST_MS = 5.5 * 60 * 60 * 1000;
  const dayKey = (ms: number) => new Date(ms + IST_MS).toISOString().slice(0, 10);
  const addDays = (key: string, n: number) => {
    const d = new Date(`${key}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const mondayOf = (key: string) => {
    const dow = new Date(`${key}T00:00:00Z`).getUTCDay(); // 0=Sun
    return addDays(key, -((dow + 6) % 7));
  };

  const publishedDays = new Set(
    publishedAts.filter(Boolean).map((iso) => dayKey(new Date(iso).getTime()))
  );
  const weekSet = new Set([...publishedDays].map(mondayOf));

  const nowKey = dayKey(Date.now());
  const thisWeek = mondayOf(nowKey);
  // Grace: an in-progress week with no post yet counts from last week.
  let cursor = weekSet.has(thisWeek) ? thisWeek : addDays(thisWeek, -7);
  let weeks = 0;
  while (weekSet.has(cursor)) {
    weeks++;
    cursor = addDays(cursor, -7);
  }

  const slotLabels: Array<[string, number]> = [
    ["Tue", 2],
    ["Wed", 3],
    ["Fri", 5],
  ];
  const slots: StreakSlot[] = slotLabels.map(([label, dow]) => {
    const key = addDays(thisWeek, (dow - 1 + 7) % 7);
    return { label, done: publishedDays.has(key), future: key > nowKey };
  });

  return { weeks, slots };
}

export default async function OverviewPage() {
  // Demo mode (no Supabase): render the client loader, which reads the
  // user's real local data and boots live Google News research. No seeded
  // placeholder rows anywhere.
  if (!isSupabaseConfigured()) {
    return <DemoOverview />;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");

  // First visit for a brand-new account: boot live research so the overview
  // shows real headlines instead of an empty state.
  const { count: topicCount } = await supabase
    .from("research_topics")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id);
  if (!topicCount) {
    try {
      await runResearch(user.id);
    } catch (e) {
      console.error("overview research bootstrap failed:", e);
    }
  }

  const [drafts, scheduled, topics, pillarRes, publishedRes] = await Promise.all([
    supabase.from("post_drafts").select("status, created_at").eq("user_id", user.id),
    supabase.from("scheduled_posts").select("status, publish_at").eq("user_id", user.id),
    supabase
      .from("research_topics")
      .select("title, composite_score, created_at, is_rejected")
      .eq("user_id", user.id)
      .order("composite_score", { ascending: false })
      .limit(6),
    supabase
      .from("content_pillars")
      .select("name, weight")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .order("sort_order", { ascending: true }),
    supabase
      .from("published_posts")
      .select("published_at")
      .eq("user_id", user.id)
      .not("published_at", "is", null),
  ]);

  const draftList = (drafts.data || []) as DraftRow[];
  const scheduledList = (scheduled.data || []) as ScheduledRow[];
  const topicList = (topics.data || []) as TopicRow[];
  const pillars = (pillarRes.data || []) as Pillar[];
  const streak = computeStreak((publishedRes.data || []).map((r: any) => r.published_at));

  // Opportunistic publishing: the schedule fires at most every 15 minutes,
  // so also process due posts whenever anyone opens the overview — a post
  // goes out the moment the studio is in use instead of waiting for the
  // next tick. Runs after the response; the atomic claim inside
  // processDuePosts makes concurrent runs safe (never double-posts).
  after(() => processDuePosts().catch(() => {}));

  return (
    <OverviewView
      draftList={draftList}
      scheduledList={scheduledList}
      topicList={topicList}
      pillars={pillars}
      streak={streak}
    />
  );
}
