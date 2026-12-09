import { NextResponse } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit, clientIp, tooManyRequests } from "@/lib/rate-limit";
import { logEvent, logEventThrottled } from "@/lib/monitoring";

export const dynamic = "force-dynamic";

/**
 * Real-mode signup: creates the user with the service-role key and
 * email_confirm: true, then signs them in via SSR cookies — so the flow
 * works regardless of the Supabase email Site-URL configuration and the
 * user lands in the dashboard immediately.
 */
export async function POST(req: Request) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    await logEvent({
      category: "auth",
      event: "signup.not_configured",
      route: "/api/auth/signup",
      status: 500,
      detail: "Supabase env vars missing on the server",
    });
    return NextResponse.json({ error: "Authentication is not configured." }, { status: 500 });
  }

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const email = String(payload?.email || "").trim().toLowerCase();
  const password = String(payload?.password || "");

  // This route calls the Admin API directly, which bypasses GoTrue's own
  // endpoint rate limits — so enforce a per-IP window here (10 signups /
  // hour is far above any human need but stops mass account creation).
  const rl = await rateLimit("signup", clientIp(req), 10, 3600);
  if (!rl.ok) return tooManyRequests(rl.retryAfterSeconds);

  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  if (password.length < 6) {
    return NextResponse.json(
      { error: "Password must be at least 6 characters." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    await logEvent({
      category: "auth",
      event: "signup.no_service_role",
      route: "/api/auth/signup",
      status: 500,
      detail: "SUPABASE_SERVICE_ROLE_KEY missing on the server",
    });
    return NextResponse.json(
      { error: "Server auth is not configured (missing service-role key)." },
      { status: 500 }
    );
  }

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  if (createErr) {
    const msg = createErr.message || "Could not create the account.";
    // Supabase reports duplicates as "already registered" / 422.
    const friendly = /already|exists|registered/i.test(msg)
      ? "An account with this email already exists — sign in instead."
      : msg;
    return NextResponse.json({ error: friendly }, { status: 400 });
  }

  // Sign the new user in with a client whose cookie setters actually write
  // (route handlers may mutate the cookie store; server components may not —
  // that's why lib/supabase/server.ts uses no-op setters).
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          try {
            cookieStore.set(name, value, options);
          } catch {
            /* called from a context where cookies are read-only */
          }
        },
        remove(name: string, options: CookieOptions) {
          try {
            cookieStore.set(name, "", { ...options, maxAge: 0 });
          } catch {
            /* ignore */
          }
        },
      },
    }
  );

  const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
  if (signInErr) {
    await logEventThrottled(
      `signup.signin:${created.user?.id || "unknown"}`,
      60_000,
      {
        category: "auth",
        event: "signup.post_create_signin_failed",
        userId: created.user?.id || null,
        route: "/api/auth/signup",
        status: 500,
        detail: signInErr.message,
      }
    );
    return NextResponse.json(
      { error: "Account created but sign-in failed — please sign in." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, userId: created.user?.id || null });
}
