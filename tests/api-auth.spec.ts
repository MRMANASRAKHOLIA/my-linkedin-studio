import { test, expect } from "@playwright/test";
import { testEmail, TEST_PASSWORD } from "./helpers/env";

const BASE = "https://my-linkedin-studio.vercel.app";

/**
 * Regression: every protected API endpoint must reject unauthenticated
 * callers (401), the cron endpoint must reject missing/wrong secrets,
 * signup must validate input, and security headers must stay present.
 */

const PROTECTED_GET: string[] = [
  "/api/brand",
  "/api/calendar",
  "/api/drafts",
  "/api/ideas",
  "/api/published",
  "/api/queue",
  "/api/settings",
  "/api/analytics",
  "/api/research?action=list",
  "/api/integrations/linkedin",
  "/api/admin/health",
];

test.describe("unauthenticated API access", () => {
  for (const path of PROTECTED_GET) {
    test(`GET ${path} → 401`, async ({ request }) => {
      const res = await request.get(path);
      expect(res.status()).toBe(401);
      const body = await res.json();
      expect(body.error).toBeTruthy();
    });
  }

  test("POST /api/queue (no session) → 401", async ({ request }) => {
    const res = await request.post("/api/queue", { data: { action: "cancel", id: "x" } });
    expect(res.status()).toBe(401);
  });

  test("POST /api/auth/signup (no session, valid body) → 200", async ({ request }) => {
    // Signup is intentionally public; this proves it works end-to-end.
    const res = await request.post("/api/auth/signup", {
      data: { email: testEmail("smoke"), password: TEST_PASSWORD },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
  });
});

test.describe("cron endpoint authentication", () => {
  test("no secret → 401", async ({ request }) => {
    const res = await request.get("/api/cron/publish");
    expect(res.status()).toBe(401);
  });

  test("wrong bearer secret → 401", async ({ request }) => {
    const res = await request.get("/api/cron/publish", {
      headers: { Authorization: "Bearer definitely-not-the-secret" },
    });
    expect(res.status()).toBe(401);
  });
});

test.describe("signup input validation", () => {
  test("invalid email → 400", async ({ request }) => {
    const res = await request.post("/api/auth/signup", {
      data: { email: "not-an-email", password: TEST_PASSWORD },
    });
    expect(res.status()).toBe(400);
  });

  test("short password → 400", async ({ request }) => {
    const res = await request.post("/api/auth/signup", {
      data: { email: testEmail("short"), password: "123" },
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/at least 6/i);
  });

  test("malformed JSON body → 400", async ({ request }) => {
    const res = await request.post("/api/auth/signup", {
      data: "{not json",
      headers: { "Content-Type": "application/json" },
    });
    expect(res.status()).toBe(400);
  });
});

test.describe("production hygiene (regression)", () => {
  test("security headers present", async ({ request }) => {
    const res = await request.get("/");
    const h = res.headers();
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-frame-options"]).toBe("SAMEORIGIN");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["strict-transport-security"]).toContain("max-age=");
    expect(h["permissions-policy"]).toContain("camera=()");
  });

  test("robots.txt allows public pages, blocks dashboard/api", async ({ request }) => {
    const res = await request.get("/robots.txt");
    expect(res.status()).toBe(200);
    const text = await res.text();
    expect(text).toContain("Disallow: /dashboard");
    expect(text).toContain("Disallow: /api/");
    expect(text).toContain("sitemap.xml");
  });

  test("sitemap.xml lists public routes", async ({ request }) => {
    const res = await request.get("/sitemap.xml");
    expect(res.status()).toBe(200);
    const text = await res.text();
    expect(text).toContain(`${BASE}`);
    expect(text).toContain("/auth/login");
    expect(text).not.toContain("/dashboard/");
  });

  test("landing page has Open Graph tags", async ({ request }) => {
    const res = await request.get("/");
    const html = await res.text();
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain('rel="icon"');
  });

  test("custom 404 page renders", async ({ request }) => {
    const res = await request.get("/this-route-does-not-exist");
    expect(res.status()).toBe(404);
    const html = await res.text();
    expect(html).toMatch(/404|not found/i);
  });
});
