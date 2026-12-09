import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import {
  buildAuthUrl,
  exchangeCode,
  fetchUserInfo,
  encryptToken,
  getRedirectUri,
  downgradeScopeLevel,
  isLinkedInConfigured,
  safeEqual,
  scopeLevel,
  LINKEDIN_COOKIE_PATH,
} from "@/lib/linkedin";
import { logEvent, logEventThrottled } from "@/lib/monitoring";

const cookieOpts = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: 600,
  path: LINKEDIN_COOKIE_PATH,
};

/**
 * GET /api/integrations/linkedin/callback
 * OAuth redirect target. Verifies state, exchanges the code server-side,
 * stores the encrypted token + profile, then returns to the Integrations
 * page with a `?li=` status for the UI to surface.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const cookieStore = await cookies();

  const clearOAuthCookies = () => {
    cookieStore.delete("li_oauth_state");
    cookieStore.delete("li_oauth_level");
  };
  const goto = (query: string) =>
    NextResponse.redirect(new URL(`/dashboard/integrations?${query}`, req.url));

  if (!isLinkedInConfigured()) {
    return goto("li=error&msg=not_configured");
  }

  const error = url.searchParams.get("error");
  const errorDescription = url.searchParams.get("error_description");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const savedState = cookieStore.get("li_oauth_state")?.value;
  const level = scopeLevel(cookieStore.get("li_oauth_level")?.value);

  // LinkedIn refused one of the requested scopes (e.g. r_member_postAnalytics
  // before the app product is approved). Drop one level and retry with the
  // same state so connecting still succeeds with reduced permissions.
  // LinkedIn sends `unauthorized_scope_error`; accept the bare form too.
  if (error === "unauthorized_scope" || error?.startsWith("unauthorized_scope")) {
    const next = downgradeScopeLevel(level);
    if (next && savedState) {
      cookieStore.set("li_oauth_level", next, cookieOpts);
      const authUrl = buildAuthUrl({
        level: next,
        state: savedState,
        redirectUri: getRedirectUri(req),
      });
      return NextResponse.redirect(authUrl);
    }
    clearOAuthCookies();
    await logEvent({
      level: "warn",
      category: "linkedin",
      event: "linkedin.oauth.scope_denied",
      route: "/api/integrations/linkedin/callback",
      detail: `scope retry exhausted at level ${level}`,
    });
    return goto("li=error&msg=scope");
  }

  if (error) {
    clearOAuthCookies();
    const msg = String(errorDescription || error).replace(/\s+/g, " ").slice(0, 120);
    await logEventThrottled("li.oauth.rejected", 60_000, {
      level: "warn",
      category: "linkedin",
      event: "linkedin.oauth.rejected",
      route: "/api/integrations/linkedin/callback",
      detail: msg,
    });
    return goto(`li=error&msg=${encodeURIComponent(msg)}`);
  }

  if (!code || !state || !savedState || !safeEqual(state, savedState)) {
    clearOAuthCookies();
    // Attacker-triggerable (bogus state) — throttled to one row per minute.
    await logEventThrottled("li.oauth.state", 60_000, {
      level: "warn",
      category: "auth",
      event: "linkedin.oauth.state_mismatch",
      route: "/api/integrations/linkedin/callback",
      detail: "missing or mismatched oauth state cookie",
    });
    return goto("li=error&msg=state");
  }

  // The connection is saved against the signed-in user — never anonymously.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    clearOAuthCookies();
    return NextResponse.redirect(new URL("/auth/login?msg=linkedin_signin", req.url));
  }

  try {
    const token = await exchangeCode({ code, redirectUri: getRedirectUri(req) });
    const info = await fetchUserInfo(token.accessToken);

    const { error: upsertErr } = await supabase.from("integrations").upsert(
      {
        user_id: user.id,
        provider: "linkedin",
        provider_account_id: info.sub,
        access_token_encrypted: encryptToken(token.accessToken),
        // LinkedIn issues no refresh tokens (tokens last ~60 days).
        refresh_token_encrypted: null,
        token_expires_at: new Date(Date.now() + token.expiresIn * 1000).toISOString(),
        scopes: token.grantedScopes,
        is_active: true,
        profile_name: info.name,
        profile_picture_url: info.picture,
        profile_email: info.email,
        // A new token may carry new permissions — drop the old account
        // statistics snapshot so the next Analytics load fetches fresh.
        stats_cache: null,
        stats_fetched_at: null,
        connected_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,provider" }
    );
    if (upsertErr) throw new Error(upsertErr.message);

    clearOAuthCookies();
    return goto("li=connected");
  } catch (e: any) {
    clearOAuthCookies();
    const msg = String(e?.message || "connect_failed").replace(/\s+/g, " ").slice(0, 120);
    await logEventThrottled("li.oauth.connect", 60_000, {
      level: "error",
      category: "linkedin",
      event: "linkedin.oauth.connect_failed",
      route: "/api/integrations/linkedin/callback",
      detail: msg,
    });
    return goto(`li=error&msg=${encodeURIComponent(msg)}`);
  }
}
