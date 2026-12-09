import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/demo/config";

// Demo-mode stub: auth reports "no user" (so API routes return 401 instead
// of crashing) and any query throws a clear message. In demo mode the
// client-side pages never reach these routes — they use the localStorage
// demo backend via demoFetch.
const demoStub = {
  auth: {
    getUser: async () => ({ data: { user: null }, error: null }),
    getSession: async () => ({ data: { session: null }, error: null }),
  },
  from: () => {
    throw new Error(
      "Demo mode: the database is not configured. Add Supabase environment variables to enable persistence."
    );
  },
};

async function buildRealClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
        // These are needed for server-side auth flows (sign-in, sign-out, etc.)
        // but in the App Router we mostly read cookies. We provide no-ops for
        // set/remove to avoid mutating the read-only cookieStore here.
        set(_name: string, _value: string, _options: CookieOptions) {
          // Intentionally no-op: cookie writes handled via Route Handlers.
        },
        remove(_name: string, _options: CookieOptions) {
          // Intentionally no-op.
        },
      },
    }
  );
}

type RealClient = Awaited<ReturnType<typeof buildRealClient>>;

export const createClient = cache(async (): Promise<RealClient> => {
  if (!isSupabaseConfigured()) {
    return demoStub as unknown as RealClient;
  }
  return buildRealClient();
});

export type SupabaseClient = RealClient;
