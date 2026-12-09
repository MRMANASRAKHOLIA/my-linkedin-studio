// ---------------------------------------------------------------------------
// Google Gemini provider — free tier (generativelanguage.googleapis.com).
// Key stays server-side; never exposed to the browser.
// ---------------------------------------------------------------------------

import { logEventThrottled } from "@/lib/monitoring";

// Tried in order: the configured model first, then these fallbacks.
// gemini-2.0-flash was retired by Google; these are the current free-tier models.
const DEFAULT_MODELS = ["gemini-3.5-flash", "gemini-3.5-flash-lite"];

export function geminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

export function geminiModel(): string {
  return process.env.GEMINI_MODEL || DEFAULT_MODELS[0];
}

function modelCandidates(): string[] {
  const primary = geminiModel();
  return [primary, ...DEFAULT_MODELS.filter((m) => m !== primary)];
}

/**
 * Call Gemini with a system prompt + user prompt and return the raw text.
 * Returns null on any failure so callers can fall back gracefully.
 */
export async function geminiComplete(system: string, user: string): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;

  let lastFailure = "";
  for (const model of modelCandidates()) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text: user }] }],
            generationConfig: {
              temperature: 0.8,
              // Headroom for thinking tokens on Gemini 3.x models.
              maxOutputTokens: 8192,
              responseMimeType: "application/json",
            },
          }),
          cache: "no-store",
          signal:
            typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
              ? AbortSignal.timeout(45000)
              : undefined,
        }
      );

      if (!res.ok) {
        lastFailure = `${model} HTTP ${res.status}`;
        console.error(`Gemini ${model} ${res.status}: ${(await res.text()).slice(0, 300)}`);
        continue; // try the next candidate model
      }

      const data = await res.json();
      const text: string =
        data?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text || "")
          .join("") || "";
      if (text.trim()) return text.trim();
      // Empty response (e.g. token budget eaten by thinking) — try next model.
      console.error(`Gemini ${model}: empty response, trying next model`);
    } catch (e: any) {
      lastFailure = `${model} ${e?.message || e}`;
      console.error(`Gemini ${model} request failed`, e);
    }
  }
  // Every candidate model failed — surface it once per minute for the
  // health dashboard (503 high-demand spikes are usually transient).
  await logEventThrottled(
    "gemini.exhausted",
    60_000,
    {
      level: "error",
      category: "gemini",
      event: "gemini.all_models_failed",
      detail: lastFailure || "no candidate produced output",
    }
  );
  return null;
}

/** Parse a JSON-ish response defensively (strips code fences, finds first object). */
export function parseJsonLoose<T>(raw: string): T | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/^\s*```(?:json)?/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}
