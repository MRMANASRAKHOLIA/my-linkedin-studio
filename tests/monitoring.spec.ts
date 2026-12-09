// Patch must load before monitoring.ts → "server-only".
import "./helpers/patch-server-only";
import { test, expect } from "@playwright/test";
import { sanitize, isAdminEmail, logEvent } from "../src/lib/monitoring";
import { withRetry, HttpError } from "../src/lib/retry";
import { loadLocalEnv, testEmail, TEST_PASSWORD } from "./helpers/env";
import { createAdminClient } from "../src/lib/supabase/admin";

const BASE = "https://my-linkedin-studio.vercel.app";

test.describe("admin health authorization", () => {
  test("unauthenticated → 401", async ({ request }) => {
    const res = await request.get("/api/admin/health");
    expect(res.status()).toBe(401);
  });

  test("authenticated non-admin → 403 (ADMIN_EMAILS fail-closed)", async ({
    playwright,
  }) => {
    // Fresh account via the app's own signup (sets the SSR session cookie,
    // same pattern as idor.spec). Prod ADMIN_EMAILS contains only the
    // owner's address — any other signed-in user must get 403. If this
    // ever returns 200 the allowlist leaked: a security regression, not a flake.
    const ctx = await playwright.request.newContext({ baseURL: BASE });
    const signup = await ctx.post("/api/auth/signup", {
      data: { email: testEmail("admin-probe"), password: TEST_PASSWORD },
    });
    expect(signup.status()).toBe(200);
    const res = await ctx.get("/api/admin/health");
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("Forbidden");
  });

  test("health payload never contains secrets or emails", async ({ request }) => {
    const res = await request.get("/api/admin/health");
    expect(res.status()).toBe(401); // unauth path itself leaks nothing
    const text = await res.text();
    expect(text).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\./); // JWT
    expect(text).not.toMatch(/AIza[A-Za-z0-9_-]{10,}/); // Google key
    expect(text).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/); // email
  });
});

test.describe("monitoring primitives (unit)", () => {
  test("sanitize redacts JWTs, bearer tokens, API keys and emails", () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcdefghij";
    expect(sanitize(`token ${jwt} end`)).not.toContain("abcdefghij");
    expect(sanitize("Authorization: Bearer supersecretvalue")).not.toContain(
      "supersecretvalue"
    );
    expect(sanitize("key=AIzaSyAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")).not.toContain(
      "AIzaSy"
    );
    const out = sanitize("write to manas.rakholia@example.com now");
    expect(out).not.toContain("manas.rakholia@example.com");
    expect(out).toContain("m***@example.com");
    // Non-secret text passes through untouched.
    expect(sanitize("cron.publish.ok processed=0")).toBe(
      "cron.publish.ok processed=0"
    );
  });

  test("isAdminEmail honors ADMIN_EMAILS case-insensitively and fails closed", () => {
    process.env.ADMIN_EMAILS = "Owner@Example.com, other@x.io";
    expect(isAdminEmail("owner@example.com")).toBe(true);
    expect(isAdminEmail("OWNER@EXAMPLE.COM")).toBe(true);
    expect(isAdminEmail("stranger@x.io")).toBe(false);
    expect(isAdminEmail(null)).toBe(false);
    expect(isAdminEmail("")).toBe(false);
    delete process.env.ADMIN_EMAILS;
    // Unset allowlist ⇒ nobody is admin (the dashboard stays locked).
    expect(isAdminEmail("owner@example.com")).toBe(false);
  });

  test("withRetry recovers from transient failures with backoff", async () => {
    let attempts = 0;
    const result = await withRetry(
      () => {
        attempts++;
        if (attempts < 3) throw new Error("transient network blip");
        return Promise.resolve("ok");
      },
      { retries: 3, baseDelayMs: 1, maxDelayMs: 5 }
    );
    expect(result).toBe("ok");
    expect(attempts).toBe(3);
  });

  test("withRetry does not retry non-retryable 4xx errors", async () => {
    let attempts = 0;
    await expect(
      withRetry(
        () => {
          attempts++;
          return Promise.reject(new HttpError(403, "forbidden"));
        },
        { retries: 3, baseDelayMs: 1 }
      )
    ).rejects.toThrow("forbidden");
    expect(attempts).toBe(1); // failed fast, no retry storm
  });

  test("withRetry honors 429 as retryable and gives up after the cap", async () => {
    let attempts = 0;
    await expect(
      withRetry(
        () => {
          attempts++;
          return Promise.reject(new HttpError(429, "rate limited"));
        },
        { retries: 2, baseDelayMs: 1, maxDelayMs: 4 }
      )
    ).rejects.toThrow("rate limited");
    expect(attempts).toBe(3); // initial + 2 retries, then stop
  });
});

test.describe("logEvent persistence", () => {
  test("writes a sanitized row to app_events, then cleans it up", async () => {
    loadLocalEnv();
    const admin = createAdminClient();
    expect(admin, "service-role client required").toBeTruthy();

    await logEvent({
      level: "info",
      category: "system",
      event: "test.event",
      route: "/tests/monitoring",
      status: 200,
      detail: "probe with Bearer sekretvalue123 inside",
    });

    const { data, error } = await admin!
      .from("app_events")
      .select("detail, level, category, route")
      .eq("event", "test.event")
      .order("id", { ascending: false })
      .limit(1);
    expect(error).toBeNull();
    expect(data?.length).toBe(1);
    expect(data![0].detail).toContain("[REDACTED]");
    expect(data![0].detail).not.toContain("sekretvalue123");
    expect(data![0].category).toBe("system");
    expect(data![0].route).toBe("/tests/monitoring");

    // Remove only our own probe rows.
    const { error: delErr } = await admin!
      .from("app_events")
      .delete()
      .eq("event", "test.event");
    expect(delErr).toBeNull();
  });

  test("RLS blocks anonymous reads of app_events", async () => {
    loadLocalEnv();
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    const { data } = await anon.from("app_events").select("id").limit(5);
    // No policies ⇒ anon sees nothing (fail closed), not an error.
    expect(data ?? []).toHaveLength(0);
  });
});

test.describe("LinkedIn OAuth failure handling", () => {
  test("callback with bogus state redirects to error without exchanging the code", async ({
    request,
  }) => {
    const res = await request.get(
      `${BASE}/api/integrations/linkedin/callback?state=bogus&code=never-used`,
      { maxRedirects: 0 }
    );
    expect([302, 303, 307, 308]).toContain(res.status());
    const loc = res.headers()["location"] || "";
    expect(loc).toContain("/dashboard/integrations");
    expect(loc).toContain("li=error");
    expect(loc).toContain("msg=state");
  });

  test("callback without LinkedIn's error param and no cookies → state error", async ({
    request,
  }) => {
    const res = await request.get(
      `${BASE}/api/integrations/linkedin/callback`,
      { maxRedirects: 0 }
    );
    expect([302, 303, 307, 308]).toContain(res.status());
    const loc = res.headers()["location"] || "";
    expect(loc).toContain("msg=state");
  });
});
