// Patch must load before supabase-js (WebSocket stub for local Node 20).
import "./helpers/patch-server-only";
import { test, expect, APIRequestContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { loadLocalEnv, testEmail, TEST_PASSWORD } from "./helpers/env";

/**
 * Cross-user isolation (IDOR + RLS): user B must never read, mutate or
 * delete user A's rows — through the app's API routes AND through direct
 * PostgREST calls with B's JWT.
 *
 * Deliberately ONE test: all steps share two signed-in contexts, and
 * cross-test globals proved fragile across worker lifecycles.
 */
test("cross-user isolation: B cannot see, delete or mutate A's data", async ({
  playwright,
}) => {
  const baseURL = "https://my-linkedin-studio.vercel.app";
  const ctxA = await playwright.request.newContext({ baseURL });
  const ctxB = await playwright.request.newContext({ baseURL });

  try {
    // --- setup: two users, A schedules a post ---
    const aEmail = testEmail("idor-a");
    const bEmail = testEmail("idor-b");
    expect(
      (await ctxA.post("/api/auth/signup", { data: { email: aEmail, password: TEST_PASSWORD } })).status()
    ).toBe(200);
    expect(
      (await ctxB.post("/api/auth/signup", { data: { email: bEmail, password: TEST_PASSWORD } })).status()
    ).toBe(200);

    const publishAt = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    // API contract: POST /api/calendar reads { body } (aliased server-side
    // to manualBody). Sending `manualBody` created null-bodied orphan rows.
    const createRes = await ctxA.post("/api/calendar", {
      data: { publishAt, body: "IDOR probe post (safe to delete)" },
    });
    expect(createRes.status()).toBe(200);
    const aPostId = (await createRes.json()).scheduledPost?.id;
    expect(aPostId).toBeTruthy();

    // --- B tries to delete A's post: must 404 ---
    const delB = await ctxB.delete(`/api/calendar?id=${aPostId}`);
    expect(delB.status()).toBe(404);
    expect((await delB.json()).error).toMatch(/not found/i);

    // --- B's queue listing never contains A's post ---
    const listB = await ctxB.get("/api/queue?action=list");
    expect(listB.status()).toBe(200);
    expect(JSON.stringify((await listB.json()).items || [])).not.toContain(aPostId);

    // --- B's cancel attempt has no side effect on A's row ---
    await ctxB.post("/api/queue", { data: { action: "cancel", id: aPostId } });
    const listA = await ctxA.get("/api/queue?action=list");
    const aItems = (await listA.json()).items || [];
    const aRow = aItems.find((r: any) => r.id === aPostId);
    expect(aRow, "A's post must still exist").toBeTruthy();
    expect(aRow.status).toBe("scheduled");

    // --- direct PostgREST with B's JWT: RLS hides and blocks A's row ---
    loadLocalEnv();
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    expect(url).toBeTruthy();
    expect(anon).toBeTruthy();

    const sbB = createClient(url, anon);
    const loginB = await sbB.auth.signInWithPassword({ email: bEmail, password: TEST_PASSWORD });
    expect(loginB.error).toBeNull();

    const { data: bRows } = await sbB.from("scheduled_posts").select("id");
    expect((bRows || []).map((r) => r.id)).not.toContain(aPostId);

    const del = await sbB.from("scheduled_posts").delete().eq("id", aPostId).select("id");
    expect(del.data || []).toHaveLength(0);

    const sbA = createClient(url, anon);
    const loginA = await sbA.auth.signInWithPassword({ email: aEmail, password: TEST_PASSWORD });
    expect(loginA.error).toBeNull();
    const { data: aRows } = await sbA.from("scheduled_posts").select("id").eq("id", aPostId);
    expect((aRows || []).length, "A's row must survive B's delete attempt").toBe(1);

    // --- cleanup: A deletes their own post (BEFORE signOut — the default
    // signOut scope is "global", which revokes every session of that user,
    // including ctxA's cookie session, and would 401 this delete) ---
    const cleanup = await ctxA.delete(`/api/calendar?id=${aPostId}`);
    expect(cleanup.status()).toBe(200);
    const listAfter = await ctxA.get("/api/queue?action=list");
    expect(JSON.stringify((await listAfter.json()).items || [])).not.toContain(aPostId);

    await sbA.auth.signOut({ scope: "local" });
    await sbB.auth.signOut({ scope: "local" });
  } finally {
    await ctxA.dispose();
    await ctxB.dispose();
  }
});
