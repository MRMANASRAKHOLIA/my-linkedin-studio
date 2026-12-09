import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/demo/config";
import { ensureOnboarding } from "@/lib/supabase/onboarding";
import { isAdminEmail } from "@/lib/monitoring";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let isAdmin = false;

  // Demo mode: no Supabase configured — allow access and let the client-side
  // demo backend (localStorage) serve all data.
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    // getUser() authenticates against the Supabase Auth server; getSession()
    // only reads the cookie and can be spoofed (Supabase warns about this
    // on every request when used as an auth gate).
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      redirect("/auth/login");
    }

    // Admin visibility is decided server-side from ADMIN_EMAILS — the
    // client never learns who else is on the allowlist.
    isAdmin = isAdminEmail(user.email);

    // First authenticated render seeds default pillars, brand profile and
    // preferences so every screen works immediately after signup.
    await ensureOnboarding(user.id);
  }

  return (
    <DashboardShell isAdmin={isAdmin}>
      {children}
    </DashboardShell>
  );
}
