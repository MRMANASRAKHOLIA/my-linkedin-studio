import { readFileSync } from "fs";
import { resolve } from "path";

/**
 * Load local .env.local into process.env (names never printed).
 * Used by tests that talk to Supabase directly (RLS probes, limiter unit).
 * Values already present in the environment win.
 */
export function loadLocalEnv(): void {
  try {
    const raw = readFileSync(resolve(__dirname, "../../.env.local"), "utf8");
    for (const line of raw.split("\n")) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let value = m[2];
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!process.env[m[1]]) process.env[m[1]] = value;
    }
  } catch {
    /* no .env.local — callers must handle missing vars */
  }
}

/** Unique test-account email (prefixed so cleanup SQL can find them). */
export function testEmail(prefix: string): string {
  return `pw-${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

export const TEST_PASSWORD = "TestPass!2026";
