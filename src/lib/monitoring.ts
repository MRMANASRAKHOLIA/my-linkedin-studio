import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Structured server-side monitoring.
 *
 * Every event goes to two places:
 *   1. stdout as one JSON line — Vercel's log explorer greps these for free;
 *   2. the `app_events` table (migration 009) — powers the admin health
 *      dashboard: recent failures, cron history, recurring-failure alerts.
 *
 * Safety rules:
 *   - Sanitization runs on every detail string: tokens, API keys, JWTs and
 *     email addresses never reach logs or the database.
 *   - logEvent() never throws — monitoring must not break the request or
 *     the cron job it is observing.
 *   - Only failure outcomes, cron runs and publish results are recorded;
 *     routine successful API traffic is NOT logged (no cost/latency creep).
 */

export type EventLevel = "info" | "warn" | "error";
export type EventCategory =
  | "api"
  | "cron"
  | "auth"
  | "db"
  | "linkedin"
  | "gemini"
  | "rate_limit"
  | "system";

export interface EventInput {
  level?: EventLevel;
  category: EventCategory;
  event: string; // machine name: "cron.publish.ok", "gemini.503"
  userId?: string | null;
  route?: string | null;
  status?: number | null;
  durationMs?: number | null;
  detail?: string | null;
}

const REDACTIONS: Array<[RegExp, string]> = [
  // JWTs (Supabase session, LinkedIn id_token)
  [/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]+/g, "[REDACTED-JWT]"],
  // Authorization headers
  [/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]"],
  // Known key shapes: Google AI, LinkedIn client secrets, generic keys
  [/AIza[A-Za-z0-9_-]{10,}/g, "[REDACTED-KEY]"],
  [/WPL_AP1[A-Za-z0-9]*/g, "[REDACTED-KEY]"],
  [/\bsk-[A-Za-z0-9_-]{10,}/g, "[REDACTED-KEY]"],
  [/[?&](key|api_key|apikey|secret|token|password)=[^&\s"']+/gi, "$1=[REDACTED]"],
  // Personal information: mask the local part, keep the domain for debugging
  [
    /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g,
    "$1***@$2",
  ],
];

/** Strip secrets/PII from any string destined for logs or app_events. */
export function sanitize(text: string): string {
  let out = String(text);
  for (const [re, replacement] of REDACTIONS) out = out.replace(re, replacement);
  return out.slice(0, 1000); // bound storage per event
}

/** Record one monitoring event. Never throws. */
export async function logEvent(input: EventInput): Promise<void> {
  const level: EventLevel = input.level ?? "error";
  const detail = input.detail ? sanitize(input.detail) : null;

  // 1) Structured stdout line — visible in Vercel logs immediately.
  try {
    const line = JSON.stringify({
      t: new Date().toISOString(),
      level,
      category: input.category,
      event: input.event,
      ...(input.route ? { route: input.route } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(input.durationMs != null ? { ms: input.durationMs } : {}),
      ...(detail ? { detail } : {}),
    });
    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    else console.log(line);
  } catch {
    /* stdout formatting must never break the caller */
  }

  // 2) Durable row for the admin dashboard. Fire after the console line so
  //    the log is available even if the DB insert fails.
  try {
    const admin = createAdminClient();
    if (!admin) return; // demo mode: console line is enough
    const { error } = await admin.from("app_events").insert({
      level,
      category: input.category,
      event: input.event,
      user_id: input.userId ?? null,
      route: input.route ?? null,
      status: input.status ?? null,
      duration_ms: input.durationMs ?? null,
      detail,
    });
    if (error) console.error(JSON.stringify({ t: new Date().toISOString(), level: "warn", category: "system", event: "monitoring.insert_failed", detail: error.message }));
  } catch (e: any) {
    console.error(JSON.stringify({ t: new Date().toISOString(), level: "warn", category: "system", event: "monitoring.insert_failed", detail: e?.message || String(e) }));
  }
}

/**
 * Admin allowlist from the ADMIN_EMAILS env var (comma-separated).
 * Compared case-insensitively. Empty/unset = nobody is admin, so the
 * health dashboard fails closed.
 */
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return adminEmails().includes(email.trim().toLowerCase());
}

/** Keep app_events at ~30 days of history (≈3k rows) — called from cron. */
export async function pruneEvents(): Promise<void> {
  try {
    const admin = createAdminClient();
    if (!admin) return;
    await admin
      .from("app_events")
      .delete()
      .lt("ts", new Date(Date.now() - 30 * 86_400_000).toISOString());
  } catch {
    /* pruning is best-effort */
  }
}

/**
 * Throttled variant for events an attacker can trigger at will
 * (unauthorized cron hits, rate-limit blocks). At most one row per
 * `minIntervalMs` per key per instance, so nobody can flood app_events
 * with inserts we then pay to store. The console line is still emitted
 * every time (Vercel request logs remain the full record).
 */
const lastThrottled = new Map<string, number>();

export async function logEventThrottled(
  key: string,
  minIntervalMs: number,
  input: EventInput
): Promise<void> {
  const now = Date.now();
  const last = lastThrottled.get(key) || 0;
  if (now - last < minIntervalMs) {
    // Still emit the structured console line (cheap, no DB write).
    try {
      console.warn(
        JSON.stringify({
          t: new Date().toISOString(),
          level: input.level ?? "warn",
          category: input.category,
          event: input.event,
          throttled: true,
          ...(input.detail ? { detail: sanitize(input.detail) } : {}),
        })
      );
    } catch {
      /* ignore */
    }
    return;
  }
  lastThrottled.set(key, now);
  if (lastThrottled.size > 1000) {
    // Bound memory: drop the coldest key.
    const oldest = lastThrottled.keys().next().value;
    if (oldest) lastThrottled.delete(oldest);
  }
  await logEvent(input);
}
