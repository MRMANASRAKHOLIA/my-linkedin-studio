import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminEmail, sanitize } from "@/lib/monitoring";

/**
 * GET /api/admin/health
 *
 * Admin-only system health: service status, cron execution history,
 * recent failures, recurring-failure alerts and queue state.
 *
 * Access control (fail closed):
 *   - 401 when unauthenticated;
 *   - 403 when authenticated but the email is not in ADMIN_EMAILS
 *     (unset ADMIN_EMAILS ⇒ nobody passes);
 *   - only aggregates are returned — no tokens, no emails, no user content.
 *
 * Cost: ~7 small indexed queries, only when an admin opens the page.
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAdminEmail(user.email)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Service role not configured" }, { status: 503 });
  }

  const now = new Date();
  const iso = (minsAgo: number) =>
    new Date(now.getTime() - minsAgo * 60_000).toISOString();

  // ---- app_events aggregates -----------------------------------------
  const [recentRes, cronRes, countsRes, recurringRes] = await Promise.all([
    admin
      .from("app_events")
      .select("ts, level, category, event, route, status, duration_ms, detail")
      .order("ts", { ascending: false })
      .limit(20),
    admin
      .from("app_events")
      .select("ts, level, event, status, duration_ms, detail")
      .eq("category", "cron")
      .order("ts", { ascending: false })
      .limit(10),
    admin
      .from("app_events")
      .select("level, category", { count: "exact" })
      .gte("ts", iso(60 * 24)),
    // Recurring failures: same error event ≥3× in the last hour.
    admin
      .from("app_events")
      .select("event, ts")
      .in("level", ["warn", "error"])
      .gte("ts", iso(60))
      .limit(200),
  ]);

  const events24h = countsRes.data || [];
  const byCategory: Record<string, number> = {};
  const byLevel: Record<string, number> = {};
  for (const e of events24h) {
    byCategory[e.category] = (byCategory[e.category] || 0) + 1;
    byLevel[e.level] = (byLevel[e.level] || 0) + 1;
  }

  const hourEvents = recurringRes.data || [];
  const freq: Record<string, number> = {};
  for (const e of hourEvents) freq[e.event] = (freq[e.event] || 0) + 1;
  const recurring = Object.entries(freq)
    .filter(([, n]) => n >= 3)
    .map(([event, count]) => ({ event, count, window: "1h" }));

  // ---- queue state ----------------------------------------------------
  const [stuckRes, byStatusRes] = await Promise.all([
    admin
      .from("scheduled_posts")
      .select("id", { count: "exact", head: true })
      .eq("status", "publishing")
      .lt("updated_at", iso(15)),
    admin.from("scheduled_posts").select("status"),
  ]);
  const queue: Record<string, number> = {};
  for (const r of byStatusRes.data || []) queue[r.status] = (queue[r.status] || 0) + 1;

  // ---- cron health ----------------------------------------------------
  const cronEvents = cronRes.data || [];
  const lastCron = cronEvents[0];
  const lastCronOk = cronEvents.find((e) => e.event === "cron.publish.ok");
  const lastOkAt = lastCronOk ? new Date(lastCronOk.ts).getTime() : null;
  // Expected cadence: every 15 min (vercel.json). Missed = no success in 35 min.
  const cronMissed = lastOkAt !== null && now.getTime() - lastOkAt > 35 * 60_000;
  // A success that never appeared when the schedule should have fired.
  const neverRan = lastOkAt === null && cronEvents.length === 0;

  // ---- external services ---------------------------------------------
  const linkedinErrors24h = events24h.filter(
    (e) => e.category === "linkedin" && e.level === "error"
  ).length;
  const geminiErrors24h = events24h.filter(
    (e) => e.category === "gemini" && e.level === "error"
  ).length;

  // DB ping (proves connectivity end-to-end with the service-role client).
  const pingStart = Date.now();
  let dbOk = true;
  let dbError: string | null = null;
  try {
    const { error } = await admin.from("app_events").select("id").limit(1);
    if (error) {
      dbOk = false;
      dbError = sanitize(error.message);
    }
  } catch (e: any) {
    dbOk = false;
    dbError = sanitize(e?.message || String(e));
  }
  const dbLatencyMs = Date.now() - pingStart;

  // ---- alert list (computed, shown as a banner on the dashboard) ------
  const alerts: Array<{ severity: "critical" | "warning"; message: string }> = [];
  if (!dbOk) {
    alerts.push({ severity: "critical", message: `Database unreachable: ${dbError}` });
  }
  if (cronMissed) {
    alerts.push({
      severity: "critical",
      message: `Cron has not succeeded in >35 minutes (last success ${lastOkAt ? new Date(lastOkAt).toISOString() : "never"})`,
    });
  }
  if (neverRan && process.env.VERCEL) {
    alerts.push({ severity: "warning", message: "No cron execution recorded yet" });
  }
  if ((stuckRes.count || 0) > 0) {
    alerts.push({
      severity: "warning",
      message: `${stuckRes.count} post(s) stuck in publishing for >15 min`,
    });
  }
  for (const r of recurring) {
    alerts.push({
      severity: "warning",
      message: `Recurring failure: ${r.event} ×${r.count} in the last hour`,
    });
  }
  if (linkedinErrors24h >= 5) {
    alerts.push({
      severity: "warning",
      message: `LinkedIn API errors: ${linkedinErrors24h} in the last 24h`,
    });
  }

  return NextResponse.json({
    ok: dbOk && alerts.every((a) => a.severity !== "critical"),
    now: now.toISOString(),
    services: {
      database: { ok: dbOk, latencyMs: dbLatencyMs, error: dbError },
      linkedin: { configured: Boolean(process.env.LINKEDIN_CLIENT_ID), errors24h: linkedinErrors24h },
      gemini: { configured: Boolean(process.env.GEMINI_API_KEY), errors24h: geminiErrors24h },
      cron: {
        lastRunAt: lastCron?.ts || null,
        lastRunEvent: lastCron?.event || null,
        lastSuccessAt: lastOkAt ? new Date(lastOkAt).toISOString() : null,
        expectedEveryMinutes: 15,
        missed: cronMissed,
        history: cronEvents.map((e) => ({
          ts: e.ts,
          event: e.event,
          status: e.status,
          ms: e.duration_ms,
          detail: e.detail,
        })),
      },
      queue: { byStatus: queue, stuckPublishing: stuckRes.count || 0 },
    },
    events24h: { total: events24h.length, byLevel, byCategory },
    recurringFailures: recurring,
    recentEvents: (recentRes.data || []).map((e) => ({
      ts: e.ts,
      level: e.level,
      category: e.category,
      event: e.event,
      route: e.route,
      status: e.status,
      ms: e.duration_ms,
      detail: e.detail,
    })),
    alerts,
  });
}
