import { test, expect, Page } from "@playwright/test";
import { loadLocalEnv, TEST_PASSWORD } from "./helpers/env";

/**
 * End-to-end journeys against production: auth guard, login, full sidebar
 * navigation with zero console/network errors, logout, responsive
 * viewports (320/390/768/1440) and accessibility sweeps.
 */

const TEST_ACCOUNT = "img-e2e-1796535823712@example.com";

const DASHBOARD_ROUTES = [
  "/dashboard",
  "/dashboard/discover",
  "/dashboard/ideas",
  "/dashboard/writer",
  "/dashboard/calendar",
  "/dashboard/queue",
  "/dashboard/published",
  "/dashboard/analytics",
  "/dashboard/brand",
  "/dashboard/integrations",
  "/dashboard/settings",
];

type ErrorBag = { console: string[]; network: string[] };

function watchErrors(page: Page): ErrorBag {
  const bag: ErrorBag = { console: [], network: [] };
  page.on("pageerror", (err) => bag.console.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") bag.console.push(msg.text().slice(0, 200));
  });
  page.on("response", (res) => {
    if (res.status() >= 500) bag.network.push(`${res.status()} ${res.url()}`);
  });
  return bag;
}

async function login(page: Page) {
  await page.goto("/auth/login");
  await page.fill("#email", TEST_ACCOUNT);
  await page.fill("#password", TEST_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/dashboard/, { timeout: 45_000 });
  // Dashboard RSC render (several Supabase queries) can trail the URL change
  // on a cold start — give the h1 generous time before declaring failure.
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 30_000 });
}

/** One retry absorbs transient Vercel/edge network hiccups (ERR_TIMED_OUT). */
async function gotoWithRetry(page: Page, url: string) {
  try {
    await page.goto(url);
  } catch {
    await page.goto(url);
  }
}

test.describe("authentication", () => {
  test("unauthenticated /dashboard redirects to login", async ({ page }) => {
    await page.goto("/dashboard");
    await page.waitForURL(/\/auth\/login/, { timeout: 30_000 });
    expect(page.url()).toContain("/auth/login");
  });

  test("login lands on the dashboard with an h1", async ({ page }) => {
    const errors = watchErrors(page);
    await login(page);
    await expect(page.locator("h1").first()).toBeVisible();
    expect(errors.console, errors.console.join("\n")).toEqual([]);
    expect(errors.network, errors.network.join("\n")).toEqual([]);
  });

  test("session persists across a reload (session restoration)", async ({ page }) => {
    await login(page);
    await page.reload();
    await expect(page.locator("h1").first()).toBeVisible();
    expect(page.url()).not.toContain("/auth/login");
  });

  test("logout returns to the public site", async ({ page }) => {
    await login(page);
    await page.locator('button[aria-label="Sign out"]').click();
    await page.waitForURL(/\/auth\/login|^.*\/$/, { timeout: 20_000 });
    // After logout the dashboard must no longer render.
    await page.goto("/dashboard");
    await page.waitForURL(/\/auth\/login/, { timeout: 30_000 });
    expect(page.url()).toContain("/auth/login");
  });
});

test.describe("full navigation", () => {
  test("every dashboard route renders with zero console/network errors", async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await login(page);

    for (const route of DASHBOARD_ROUTES) {
      await gotoWithRetry(page, route);
      await expect(
        page.locator("h1").first(),
        `${route} must render an h1`
      ).toBeVisible({ timeout: 20_000 });
      // No horizontal overflow at desktop width.
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow, `${route} overflows horizontally`).toBe(false);
      // No broken images.
      const broken = await page.evaluate(
        () =>
          [...document.images].filter((i) => i.complete && i.naturalWidth === 0)
            .length
      );
      expect(broken, `${route} has broken images`).toBe(0);
    }

    expect(errors.console, errors.console.join("\n")).toEqual([]);
    expect(errors.network, errors.network.join("\n")).toEqual([]);
  });

  test("public pages render (landing, login, signup, 404)", async ({ page }) => {
    const errors = watchErrors(page);
    for (const route of ["/", "/auth/login", "/auth/signup"]) {
      await gotoWithRetry(page, route);
      await expect(page.locator("h1").first()).toBeVisible({ timeout: 20_000 });
    }
    expect(errors.console, errors.console.join("\n")).toEqual([]);
    expect(errors.network, errors.network.join("\n")).toEqual([]);

    // The 404 test intentionally loads a missing document, so the browser
    // logs an expected "Failed to load resource … 404" for it — start a
    // fresh error bag so only unexpected failures are asserted.
    errors.console.length = 0;
    errors.network.length = 0;
    await gotoWithRetry(page, "/definitely-missing-page");
    await expect(page.locator("h1").first()).toContainText(/404|not found/i);
    expect(errors.network, errors.network.join("\n")).toEqual([]);
  });
});

test.describe("responsive layout", () => {
  const VIEWPORTS = [
    { width: 320, height: 720 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ];
  const PAGES = [
    "/",
    "/auth/login",
    "/dashboard",
    "/dashboard/queue",
    "/dashboard/analytics",
    "/dashboard/writer",
  ];

  for (const vp of VIEWPORTS) {
    test(`no overflow or broken images at ${vp.width}px`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const errors = watchErrors(page);
      await login(page);

      for (const route of PAGES) {
        await gotoWithRetry(page, route);
        await expect(page.locator("h1").first()).toBeVisible({ timeout: 20_000 });
        const m = await page.evaluate(() => ({
          overflow:
            document.documentElement.scrollWidth > window.innerWidth + 1,
          scrollW: document.documentElement.scrollWidth,
          innerW: window.innerWidth,
          broken: [...document.images].filter(
            (i) => i.complete && i.naturalWidth === 0
          ).length,
        }));
        expect(m.overflow, `${route} @${vp.width}px overflows (scrollW=${m.scrollW}, inner=${m.innerW})`).toBe(
          false
        );
        expect(m.broken, `${route} @${vp.width}px broken images`).toBe(0);
      }
      expect(errors.console, errors.console.join("\n")).toEqual([]);
    });
  }
});

test.describe("accessibility sweep", () => {
  test("no empty buttons or unlabelled form controls on key pages", async ({
    page,
  }) => {
    await login(page);
    for (const route of ["/dashboard", "/dashboard/brand", "/dashboard/settings", "/dashboard/writer"]) {
      await page.goto(route);
      await expect(page.locator("h1").first()).toBeVisible({ timeout: 20_000 });
      const issues = await page.evaluate(() => {
        const emptyButtons = [...document.querySelectorAll("button")].filter(
          (b) =>
            !b.innerText.trim() &&
            !b.getAttribute("aria-label") &&
            !b.getAttribute("title") &&
            !b.closest("label")
        ).length;
        const unlabeled = [
          ...document.querySelectorAll("input, select, textarea"),
        ].filter((i) => {
          const el = i as HTMLInputElement;
          if (el.type === "hidden") return false;
          return (
            !el.getAttribute("aria-label") &&
            !el.getAttribute("placeholder") &&
            !(el.id && document.querySelector(`label[for="${el.id}"]`)) &&
            !el.closest("label")
          );
        }).length;
        return { emptyButtons, unlabeled };
      });
      expect(issues.emptyButtons, `${route} empty buttons`).toBe(0);
      expect(issues.unlabeled, `${route} unlabelled inputs`).toBe(0);
    }
  });
});
