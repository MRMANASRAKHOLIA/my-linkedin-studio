import { createAdminClient } from "@/lib/supabase/admin";
import { logEventThrottled } from "@/lib/monitoring";

/**
 * Fixed-window rate limiter backed by Postgres (see migration 008).
 *
 * Uses the service-role key, so it works across serverless instances —
 * an in-memory counter would reset on every cold start and give each
 * lambda its own private budget.
 *
 * Fails OPEN on infrastructure errors: the limiter exists to dampen
 * abuse, never to take the product down if the counter table hiccups.
 */
export async function rateLimit(
  scope: string,
  identity: string,
  limit: number,
  windowSeconds: number
): Promise<{ ok: boolean; retryAfterSeconds: number }> {
  const admin = createAdminClient();
  if (!admin) return { ok: true, retryAfterSeconds: 0 };

  try {
    const { data, error } = await admin.rpc("bump_rate_limit", {
      p_key: `${scope}:${identity}`,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error || !Array.isArray(data) || !data[0]) {
      return { ok: true, retryAfterSeconds: 0 };
    }
    const allowed = Boolean(data[0].allowed);
    if (!allowed) {
      // Attacker-triggerable: throttled so nobody can flood app_events.
      // Scope only — identity (IP/user) is deliberately not stored.
      await logEventThrottled(
        `rl:${scope}`,
        60_000,
        {
          level: "warn",
          category: "rate_limit",
          event: "rate_limit.blocked",
          detail: `scope=${scope} limit=${limit}/${windowSeconds}s`,
        }
      );
    }
    return {
      ok: allowed,
      retryAfterSeconds: Number(data[0].retry_after_seconds) || 0,
    };
  } catch {
    return { ok: true, retryAfterSeconds: 0 };
  }
}

/** Client IP from Vercel's forwarded headers (first hop). */
export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

/** Uniform 429 response with a Retry-After header. */
export function tooManyRequests(retryAfterSeconds: number): Response {
  return new Response(
    JSON.stringify({
      error: "Too many requests — please wait a moment and try again.",
    }),
    {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        "Retry-After": String(Math.max(1, retryAfterSeconds)),
      },
    }
  );
}
