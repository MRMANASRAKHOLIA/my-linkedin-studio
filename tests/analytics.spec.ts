import { test, expect, APIRequestContext } from "@playwright/test";
import { testEmail, TEST_PASSWORD } from "./helpers/env";

/**
 * Profile-growth snapshots (manual lifetime tracker):
 * create → duplicate same-IST-day blocked (409) → list → invalid input 400
 * → delete → gone. Uses a fresh account so "first snapshot today" is
 * deterministic on every run; cleans up after itself.
 */

test.describe("profile snapshots lifecycle", () => {
  let ctx: APIRequestContext;
  let createdId = "";

  test.beforeAll(async ({ playwright }) => {
    ctx = await playwright.request.newContext({
      baseURL: "https://my-linkedin-studio.vercel.app",
    });
    const res = await ctx.post("/api/auth/signup", {
      data: { email: testEmail("snap"), password: TEST_PASSWORD },
    });
    expect(res.status()).toBe(200);
  });

  test.afterAll(async () => {
    await ctx?.dispose?.();
  });

  test("create first snapshot of the day → 200 with id", async () => {
    const res = await ctx.post("/api/analytics?action=snapshots", {
      data: { followers: 120, profileViews: 340, searchAppearances: 45 },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    createdId = body.snapshot?.id || "";
    expect(createdId).toBeTruthy();
    expect(body.snapshot.followers).toBe(120);
    expect(body.snapshot.profile_views).toBe(340);
  });

  test("duplicate on the same IST day is rejected with 409", async () => {
    const res = await ctx.post("/api/analytics?action=snapshots", {
      data: { followers: 121, profileViews: 341, searchAppearances: 46 },
    });
    expect(res.status()).toBe(409);
    const body = await res.json();
    expect(body.error).toMatch(/today|already/i);
  });

  test("list returns the snapshot with numeric fields", async () => {
    const res = await ctx.get("/api/analytics?action=snapshots");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.snapshots)).toBe(true);
    expect(body.snapshots.length).toBe(1);
    expect(body.snapshots[0].id).toBe(createdId);
    expect(typeof body.snapshots[0].followers).toBe("number");
  });

  test("negative followers rejected with 400", async () => {
    const res = await ctx.post("/api/analytics?action=snapshots", {
      data: { followers: -5 },
    });
    expect(res.status()).toBe(400);
  });

  test("unauthenticated create → 401", async ({ request }) => {
    const res = await request.post("/api/analytics?action=snapshots", {
      data: { followers: 1 },
    });
    expect(res.status()).toBe(401);
  });

  test("cleanup: delete today's snapshot, list is empty", async () => {
    const del = await ctx.delete(`/api/analytics?action=snapshots&id=${createdId}`);
    expect(del.status()).toBe(200);

    const after = await ctx.get("/api/analytics?action=snapshots");
    const body = await after.json();
    expect(body.snapshots).toHaveLength(0);
  });
});
