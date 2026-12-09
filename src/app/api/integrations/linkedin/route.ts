import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import {
  buildAuthUrl,
  generateState,
  getLinkedInStatus,
  getRedirectUri,
  isLinkedInConfigured,
  LINKEDIN_COOKIE_PATH,
} from "@/lib/linkedin";

const cookieOpts = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  maxAge: 600,
  path: LINKEDIN_COOKIE_PATH,
};

/**
 * GET /api/integrations/linkedin?action=status|connect
 * status — rich connection state (profile, token expiry, granted scopes).
 * connect — starts the official OAuth flow with a random `state` kept in
 *           an httpOnly cookie (CSRF protection; LinkedIn has no PKCE).
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const action = searchParams.get("action");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (action === "status") {
    const status = await getLinkedInStatus(user.id);
    return NextResponse.json({
      ...status,
      redirectUri: getRedirectUri(req),
      demoMode: false,
    });
  }

  if (action === "connect") {
    if (!isLinkedInConfigured()) {
      return NextResponse.json(
        {
          error: "LinkedIn OAuth is not configured yet.",
          redirectUri: getRedirectUri(req),
        },
        { status: 400 }
      );
    }
    const cookieStore = await cookies();
    const state = generateState();
    const authUrl = buildAuthUrl({
      level: "4",
      state,
      redirectUri: getRedirectUri(req),
    });
    cookieStore.set("li_oauth_state", state, cookieOpts);
    cookieStore.set("li_oauth_level", "4", cookieOpts);
    return NextResponse.json({ authUrl });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

/** DELETE — disconnect: remove the stored integration (token included). */
export async function DELETE() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { error } = await supabase
    .from("integrations")
    .delete()
    .eq("user_id", user.id)
    .eq("provider", "linkedin");
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const cookieStore = await cookies();
  cookieStore.delete("li_oauth_state");
  cookieStore.delete("li_oauth_level");

  return NextResponse.json({ ok: true });
}
