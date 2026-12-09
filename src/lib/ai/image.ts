// ---------------------------------------------------------------------------
// AI cover-image background generation for drafts — free APIs only.
//
// Primary: Pollinations.ai (keyless, free, "classic" API) — a GET with the
// prompt in the URL returns the finished JPEG. The anonymous tier is flaky:
// ~1 image / 45s per IP plus intermittent 404/503 gateway blips, so all of
// those are retried up to 3 attempts with the server-provided delay honored
// (capped).
// Fallback: Gemini's image models (same pattern as geminiComplete()); on a
// free-tier key without billing those answer 429 with limit: 0, so they
// only ever help if Pollinations is down AND billing was enabled.
//
// The returned image is a BACKGROUND ONLY (no text — AI lettering comes out
// garbled). The headline typography is composed on top client-side in
// src/lib/cover.ts, which is what gives the premium LinkedIn look. The
// headline TEXT itself is a short AI-written hook (buildCoverHook below).
// ---------------------------------------------------------------------------

import { geminiComplete, parseJsonLoose } from "./gemini";

// Photo directions rotate so "Regenerate" actually produces a different
// image instead of the same composition every time.
const PHOTO_DIRECTIONS = [
  "shot on 35mm, editorial documentary photography",
  "commercial editorial photography, crisp and polished",
  "cinematic still frame, rich color grading, film-like grain",
];

export interface DraftImageSource {
  title?: string | null;
  body: string;
  hashtags?: string[] | null;
  pillar?: string | null;
}

/**
 * Background prompt built from the post itself: the hook leads, the opening
 * content anchors the scene, the pillar narrows the subject. The layout
 * rules reserve dark space at the top for the headline overlay, and faces
 * stay at a distance (AI close-ups are the tell of a low-quality cover).
 */
export function buildImagePrompt(d: DraftImageSource): string {
  const lines = String(d.body || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const hook = (lines[0] || d.title || "a LinkedIn post").slice(0, 180);
  const core = String(d.body || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 450);
  const direction = PHOTO_DIRECTIONS[Math.floor(Math.random() * PHOTO_DIRECTIONS.length)];
  const pillar = d.pillar ? ` Content pillar: "${d.pillar}".` : "";

  return [
    `Cinematic editorial photograph for a LinkedIn post cover about this topic:${pillar}`,
    `Topic: "${hook}"`,
    `Context from the post: "${core}"`,
    `Scene direction: show the single concrete moment or object that best visualizes this idea — specific to the topic, never a generic office handshake or stock-business cliché. Prefer scenes, hands, objects and environments over people.`,
    `Composition: WIDE establishing shot — any people are small, distant or seen from behind, never a close-up portrait and faces are not recognizable. All action in the lower two-thirds, clean dark empty space across the top third for a headline, balanced horizontal framing.`,
    `Quality: ${direction}. Dramatic directional lighting, deep shadows, rich saturated color, high micro-contrast, ultra sharp, photorealistic, fine detail.`,
    `Hard rules: no text of any kind, no words, no letters, no numbers, no logos, no watermarks, no captions, no UI screenshots, no collages, no borders.`,
  ].join("\n");
}

export interface GeneratedImage {
  base64: string;
  mimeType: string;
  provider: string;
}

/**
 * Short, scroll-stopping headline for the cover — written by the free
 * text model from the post itself, using the master strategy's hook
 * patterns (bold claim, surprising number, contrarian take, curiosity
 * gap, direct question). Kept honest: it must be backed by the post.
 * Returns null on any failure so callers fall back to the title/first
 * line — the image must never fail because the hook couldn't be written.
 */
export async function buildCoverHook(d: DraftImageSource): Promise<string | null> {
  const lines = String(d.body || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const hook = (lines[0] || d.title || "").slice(0, 200);
  const core = String(d.body || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 600);
  if (!hook && !core) return null;

  const system = [
    "You write the headline text that overlays a LinkedIn post's cover image.",
    "Given the post below, return ONE headline with:",
    "- Maximum 8 words — big, bold, impossible to scroll past.",
    "- One proven hook pattern: a bold claim, a surprising number or stat, a contrarian take, a curiosity gap, or a direct question to the reader.",
    "- Honest: it must be backed by the post itself — no clickbait lies.",
    "- Specific to this post's topic — never generic (no 'Unlock Your Potential').",
    "- No hashtags, no quotes, no emojis, no line breaks, no ending period.",
    "- It will be rendered in UPPERCASE, so write natural Title Case.",
    'Return ONLY JSON: {"headline":"..."}',
  ].join("\n");

  try {
    const raw = await geminiComplete(system, `Post opening line: "${hook}"\nPost content: "${core}"`);
    const parsed = parseJsonLoose<{ headline?: string }>(raw || "");
    const headline = String(parsed?.headline || "")
      .replace(/^[#"\s]+|[#"\s]+$/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    return headline || null;
  } catch {
    return null;
  }
}

const ATTEMPT_TIMEOUT_MS = 40000;
const MAX_WAIT_SECONDS = 8; // keep worst-case function time comfortably bounded
const MAX_ATTEMPTS = 3;

// 404/5xx happen intermittently on the free gateway (backend blips);
// 402/429/503 are the documented rate-limit answers. All get one more try.
function isRetryable(status: number): boolean {
  return status === 402 || status === 429 || status === 404 || status === 503 || status === 500 || status === 502;
}

function retryDelaySeconds(status: number, body: string): number {
  const match = body.match(/retry after (\d+)s/i);
  if (match) return Math.min(parseInt(match[1], 10), MAX_WAIT_SECONDS);
  if (status === 402 || status === 429) return MAX_WAIT_SECONDS; // documented 45s — cap the wait
  if (status === 503) return Math.min(10, MAX_WAIT_SECONDS);
  return 5; // 404/5xx blips: quick retry
}

/**
 * Pollinations.ai — free, keyless image generation. The prompt travels in
 * the URL; the response IS the image bytes. Transient answers (404/503/
 * 402/429) are retried up to MAX_ATTEMPTS with the server-provided delay
 * honored (capped), then the caller shows an honest error.
 */
async function pollinationsImage(prompt: string): Promise<GeneratedImage | null> {
  const seed = Math.floor(Math.random() * 1_000_000);
  const url =
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}` +
    `?width=1080&height=1080&nologo=true&seed=${seed}`;

  let lastError = "";
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, {
        cache: "no-store",
        signal:
          typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
            ? AbortSignal.timeout(ATTEMPT_TIMEOUT_MS)
            : undefined,
      });

      if (res.ok) {
        const mime = (res.headers.get("content-type") || "").split(";")[0].trim();
        if (!mime.startsWith("image/")) {
          console.error(`Pollinations returned non-image content-type: ${mime || "unknown"}`);
          return null;
        }
        const bytes = Buffer.from(await res.arrayBuffer());
        // A real cover is tens of KB; an error stub is not.
        if (bytes.length < 5000) {
          console.error(`Pollinations image too small (${bytes.length} bytes) — treating as failure`);
          return null;
        }
        return { base64: bytes.toString("base64"), mimeType: mime, provider: "pollinations" };
      }

      const body = await res.text().catch(() => "");
      lastError = `${res.status}: ${body.slice(0, 200)}`;
      if (isRetryable(res.status) && attempt < MAX_ATTEMPTS - 1) {
        const waitSec = retryDelaySeconds(res.status, body);
        console.error(`Pollinations ${res.status} (attempt ${attempt + 1}) — waiting ${waitSec}s before retry`);
        await new Promise((r) => setTimeout(r, waitSec * 1000));
        continue;
      }
      break;
    } catch (e: any) {
      console.error("Pollinations image request failed:", e?.message || e);
      lastError = e?.message || "network error";
      if (attempt < MAX_ATTEMPTS - 1) {
        await new Promise((r) => setTimeout(r, 3000));
        continue;
      }
      break;
    }
  }
  console.error(`Pollinations image failed — ${lastError}`);
  return null;
}

const DEFAULT_IMAGE_MODELS = ["gemini-2.5-flash-image", "gemini-3.1-flash-image"];

function imageModelCandidates(): string[] {
  const primary = process.env.GEMINI_IMAGE_MODEL;
  return primary
    ? [primary, ...DEFAULT_IMAGE_MODELS.filter((m) => m !== primary)]
    : DEFAULT_IMAGE_MODELS;
}

/**
 * Gemini fallback (needs a billing-enabled key; free-tier keys answer 429
 * with limit: 0 — logged honestly when that happens).
 */
async function geminiImage(prompt: string): Promise<GeneratedImage | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;

  for (const model of imageModelCandidates()) {
    for (const withAspect of [true, false]) {
      try {
        const generationConfig: Record<string, unknown> = {
          responseModalities: ["IMAGE"],
        };
        if (withAspect) generationConfig.imageConfig = { aspectRatio: "1:1" };

        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            model
          )}:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig,
            }),
            cache: "no-store",
            signal:
              typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
                ? AbortSignal.timeout(ATTEMPT_TIMEOUT_MS)
                : undefined,
          }
        );

        if (!res.ok) {
          const detail = (await res.text()).slice(0, 300);
          console.error(`Gemini image ${model} ${res.status}: ${detail}`);
          if (res.status === 400 && withAspect) continue; // aspectRatio unsupported
          break; // otherwise try the next model
        }

        const data = await res.json();
        const parts: any[] = data?.candidates?.[0]?.content?.parts || [];
        for (const p of parts) {
          if (p.inlineData?.data) {
            return {
              base64: p.inlineData.data,
              mimeType: p.inlineData.mimeType || "image/png",
              provider: `gemini:${model}`,
            };
          }
        }
        console.error(`Gemini image ${model}: response contained no image part`);
        break;
      } catch (e) {
        console.error(`Gemini image ${model} request failed`, e);
        break;
      }
    }
  }
  return null;
}

/**
 * Generate the cover BACKGROUND: Pollinations first (free, keyless), Gemini
 * as fallback. Returns null when every provider fails — callers show an
 * honest error instead of a placeholder.
 */
export async function generateCoverImage(prompt: string): Promise<GeneratedImage | null> {
  return (await pollinationsImage(prompt)) ?? (await geminiImage(prompt));
}
