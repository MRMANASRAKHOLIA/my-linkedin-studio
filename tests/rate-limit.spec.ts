// Patch must load before rate-limit.ts → admin.ts → "server-only".
import "./helpers/patch-server-only";
import { test, expect } from "@playwright/test";
import { rateLimit } from "../src/lib/rate-limit";
import { loadLocalEnv, testEmail, TEST_PASSWORD } from "./helpers/env";

/**
 * Regression tests for the rate limiter (migration 008 + src/lib/rate-limit):
 *  1. Unit: the Postgres fixed-window counter blocks the N+1th call for the
 *     same key while leaving other keys untouched.
 *  2. Integration: the public signup endpoint returns 429 with Retry-After
 *     once this IP exhausts the signup window.
 */

test.describe("rate limiter (unit)", () => {
  test("blocks after the limit, window recovers, keys are independent", async () => {
    loadLocalEnv();

    const svcKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(svcKey, "service-role key must exist in .env.local").toBeTruthy();

    const scope = "test:ratelimit";
    const identity = `probe-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const other = `probe-other-${Date.now()}`;

    // First 3 calls pass…
    for (let i = 1; i <= 3; i++) {
      const r = await rateLimit(scope, identity, 3, 600);
      expect(r.ok, `call ${i} should pass`).toBe(true);
    }
    // …4th is blocked with a positive retry hint.
    const blocked = await rateLimit(scope, identity, 3, 600);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(600);

    // A different identity is unaffected (window is per-key).
    const otherIdentity = await rateLimit(scope, other, 3, 600);
    expect(otherIdentity.ok).toBe(true);

    // A short window (1 s) recovers: block, wait, pass again.
    const shortScope = `test:short:${identity}`;
    expect((await rateLimit(shortScope, identity, 1, 1)).ok).toBe(true);
    expect((await rateLimit(shortScope, identity, 1, 1)).ok).toBe(false);
    await new Promise((r) => setTimeout(r, 1100));
    expect((await rateLimit(shortScope, identity, 1, 1)).ok).toBe(true);
  });
});

test.describe("signup endpoint rate limit (integration)", () => {
  test("returns 429 with Retry-After once the IP window is exhausted", async ({
    request,
  }) => {
    // Prior signup tests in this run consumed part of the window; keep
    // attempting until the limiter trips (it must trip well within this cap
    // because the window is 10/hour and every attempt counts).
    let saw429 = false;
    let attempts = 0;
    const maxAttempts = 16;

    while (!saw429 && attempts < maxAttempts) {
      attempts++;
      const res = await request.post("/api/auth/signup", {
        data: { email: testEmail("rl"), password: TEST_PASSWORD },
      });
      if (res.status() === 429) {
        saw429 = true;
        const retryAfter = res.headers()["retry-after"];
        expect(retryAfter, "429 must carry Retry-After").toBeTruthy();
        expect(Number(retryAfter)).toBeGreaterThan(0);
        const body = await res.json();
        expect(body.error).toMatch(/too many/i);

        // Still blocked on the immediately following attempt.
        const again = await request.post("/api/auth/signup", {
          data: { email: testEmail("rl2"), password: TEST_PASSWORD },
        });
        expect(again.status()).toBe(429);
      } else {
        // Every pre-limit response must be a normal outcome (200 or a
        // validation/duplicate 400) — never a 5xx.
        expect([200, 400], `attempt ${attempts} got ${res.status()}`).toContain(
          res.status()
        );
      }
    }

    expect(saw429, `no 429 within ${maxAttempts} attempts`).toBe(true);
  });
});
