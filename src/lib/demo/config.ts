// Detects whether real Supabase credentials are configured.
// NEXT_PUBLIC_* vars are inlined at build time, so this works on both
// the server and the client without leaking anything sensitive.
export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}
