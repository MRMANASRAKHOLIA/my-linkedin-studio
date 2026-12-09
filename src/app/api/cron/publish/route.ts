import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/demo/config";
import { processDuePosts } from "@/lib/queue";
import { logEvent, logEventThrottled, pruneEvents } from "@/lib/monitoring";

export async function GET(req: Request) {
  // Verify cron secret. Vercel sends `Authorization: Bearer ${CRON_SECRET}`
  // when the variable is defined; vercel.json also appends it as `?secret=`.
  // Either form authenticates; nothing matches when the secret is unset.
  const { searchParams } = new URL(req.url);
  const secret = searchParams.get("secret");
  const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const cronSecret = process.env.CRON_SECRET;
  const authorized = Boolean(cronSecret) && (secret === cronSecret || bearer === cronSecret);
  if (!authorized) {
    await logEventThrottled(
      "cron.unauthorized",
      60_000,
      {
        level: "warn",
        category: "auth",
        event: "cron.unauthorized",
        route: "/api/cron/publish",
        status: 401,
        detail: "cron request without a valid secret",
      }
    );
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Demo mode: no database configured — nothing to publish.
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, demo: true, processed: 0 });
  }

  const started = Date.now();
  try {
    const result = await processDuePosts();
    await logEvent({
      level: "info",
      category: "cron",
      event: "cron.publish.ok",
      route: "/api/cron/publish",
      status: 200,
      durationMs: Date.now() - started,
      detail: JSON.stringify({
        processed: result.processed,
        waiting: (result as any).waiting ?? 0,
        skipped: (result as any).skipped ?? null,
        error: (result as any).error ?? null,
      }),
    });
    // Opportunistic retention: keep ~30 days of history, cheapest on a
    // schedule that already runs every 15 minutes.
    await pruneEvents();
    return NextResponse.json(result);
  } catch (e: any) {
    await logEvent({
      level: "error",
      category: "cron",
      event: "cron.publish.failed",
      route: "/api/cron/publish",
      status: 500,
      durationMs: Date.now() - started,
      detail: e?.message || String(e),
    });
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export const dynamic = "force-dynamic";
