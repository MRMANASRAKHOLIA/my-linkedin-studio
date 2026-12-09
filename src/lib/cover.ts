// ---------------------------------------------------------------------------
// Cover composition (client-side, canvas): premium LinkedIn-style text
// overlay on the AI-generated background.
//
// AI image models render garbled lettering, so the background is generated
// WITHOUT text and the headline typography is drawn here with the real
// Inter webfont — bold uppercase, keyword highlights, scrim + vignette —
// matching the high-performing "photo + headline" feed format.
// ---------------------------------------------------------------------------

export interface CoverOptions {
  /** Short catchy headline (draft title, else the post's first line). */
  headline: string;
  /** Small bottom-left label, usually the content pillar. */
  chip?: string | null;
}

const W = 1080;
const H = 1080;
const YELLOW = "#FFD84D";
const WHITE = "#FFFFFF";

interface Token {
  text: string;
  hl: boolean;
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "your", "you", "are", "was",
  "but", "not", "how", "why", "what", "when", "from", "into", "than", "then",
  "they", "their", "our", "can", "will", "its", "has", "have", "been", "more",
  "most", "who", "whose", "his", "her", "she", "him", "had", "did", "does",
]);

/**
 * Pick up to 3 words to paint yellow — numbers/currency/percent first
 * (like the reference covers), then proper nouns. Everything else white.
 */
function tokenize(headline: string): Token[] {
  const words = headline.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return [];

  const score = (word: string, i: number): number => {
    const clean = word.replace(/[^a-z0-9₹%]/gi, "");
    if (!clean) return 0;
    if (/[0-9₹%]/.test(clean)) return 3;
    if (STOP_WORDS.has(clean.toLowerCase())) return 0;
    if (i > 0 && /^[A-Z][a-z]/.test(word) && clean.length >= 4) return 2;
    if (clean.length >= 6) return 1;
    return 0;
  };

  const highlighted = new Set(
    words
      .map((w, i) => ({ i, s: score(w, i) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 3)
      .map((x) => x.i)
  );

  return words.map((w, i) => ({ text: w.toUpperCase(), hl: highlighted.has(i) }));
}

/**
 * The app's webfont (next/font sets `--font-inter` on <body>, value looks
 * like: "Inter", "Inter Fallback"). Returns the FIRST family only, quoted
 * once, so it splices safely into `ctx.font` and `document.fonts.load()`
 * — a stray quote anywhere makes canvas silently ignore the whole
 * assignment and draw at its 10px default.
 */
function resolveFontFamily(): string {
  try {
    const raw = (
      getComputedStyle(document.body).getPropertyValue("--font-inter") ||
      getComputedStyle(document.documentElement).getPropertyValue("--font-inter")
    ).trim();
    const first = raw.split(",")[0].replace(/['"]/g, "").trim();
    if (first) return `"${first}", "Arial Black", Arial, sans-serif`;
  } catch {
    /* fall through */
  }
  return `"Arial Black", Arial, sans-serif`;
}

function wrapTokens(
  ctx: CanvasRenderingContext2D,
  tokens: Token[],
  maxWidth: number
): Token[][] {
  const space = ctx.measureText(" ").width;
  const lines: Token[][] = [];
  let current: Token[] = [];
  let width = 0;

  for (const token of tokens) {
    const tw = ctx.measureText(token.text).width;
    const add = current.length === 0 ? tw : tw + space;
    if (current.length > 0 && width + add > maxWidth) {
      lines.push(current);
      current = [token];
      width = tw;
    } else {
      current.push(token);
      width += add;
    }
  }
  if (current.length > 0) lines.push(current);
  return lines;
}

function drawHeadline(ctx: CanvasRenderingContext2D, headline: string, family: string) {
  const tokens = tokenize(headline);
  if (tokens.length === 0) return;

  const maxWidth = W - 150;
  let fontSize = 128; // short hook headlines render huge; long ones shrink to fit
  let lines: Token[][] = [];

  // Shrink until the block fits in the top ~55% (max 5 lines).
  for (; fontSize >= 46; fontSize -= 6) {
    ctx.font = `900 ${fontSize}px ${family}`;
    lines = wrapTokens(ctx, tokens, maxWidth);
    const blockH = lines.length * fontSize * 1.18;
    if (lines.length <= 5 && blockH <= H * 0.55) break;
  }
  ctx.font = `900 ${fontSize}px ${family}`;

  const lineH = fontSize * 1.18;
  const blockH = lines.length * lineH;
  let y = 66 + fontSize * 0.86; // first baseline

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,0.65)";
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;

  const space = ctx.measureText(" ").width;
  for (const line of lines) {
    const widths = line.map((t) => ctx.measureText(t.text).width);
    const total = widths.reduce((a, b) => a + b, 0) + space * (line.length - 1);
    let x = (W - total) / 2;
    line.forEach((token, i) => {
      ctx.fillStyle = token.hl ? YELLOW : WHITE;
      ctx.fillText(token.text, x, y);
      x += widths[i] + space;
    });
    y += lineH;
  }

  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

function drawChip(ctx: CanvasRenderingContext2D, label: string, family: string) {
  const text = label.toUpperCase().slice(0, 34);
  if (!text) return;
  const size = 30;
  ctx.font = `800 ${size}px ${family}`;
  const textWidth = ctx.measureText(text).width;
  const padX = 26;
  const w = textWidth + padX * 2;
  const h = size + 26;
  const x = 64;
  const y = H - 56 - h;

  ctx.fillStyle = YELLOW;
  ctx.beginPath();
  if (typeof (ctx as any).roundRect === "function") {
    (ctx as any).roundRect(x, y, w, h, 12);
  } else {
    ctx.rect(x, y, w, h);
  }
  ctx.fill();

  ctx.fillStyle = "#0B0D10";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + padX, y + h / 2 + 2);
  ctx.textBaseline = "alphabetic";
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load the generated background."));
    img.src = src;
  });
}

/**
 * Compose the final cover: graded background + scrims + headline + chip.
 * Returns a JPEG data URL (1080×1080) ready to persist.
 */
export async function composeCover(
  backgroundDataUrl: string,
  options: CoverOptions
): Promise<string> {
  const img = await loadImage(backgroundDataUrl);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");

  // Crop the generator's watermark band (bottom) and any stray lettering
  // the model rendered at the very top, then cover-fit the remaining
  // region — zoom in slightly rather than letterbox, never distort.
  const iw = img.naturalWidth || W;
  const ih = img.naturalHeight || H;
  const sx = 0;
  const sy = Math.round(ih * 0.05);
  const sw = iw;
  const sh = Math.round(ih * 0.86); // leaves the bottom 9% (watermark) out
  const scale = Math.max(W / sw, H / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  try {
    ctx.filter = "contrast(1.06) saturate(1.12)";
  } catch {
    /* older browsers: skip grading */
  }
  ctx.drawImage(img, sx, sy, sw, sh, (W - dw) / 2, (H - dh) / 2, dw, dh);
  try {
    ctx.filter = "none";
  } catch {
    /* ignore */
  }

  // Vignette — pushes focus inward, adds the cinematic feel.
  const vignette = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.34, W / 2, H * 0.5, H * 0.9);
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(1, "rgba(0,0,0,0.4)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);

  // Top scrim so white headline text stays readable on any photo.
  const topScrim = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  topScrim.addColorStop(0, "rgba(5,7,12,0.84)");
  topScrim.addColorStop(0.55, "rgba(5,7,12,0.46)");
  topScrim.addColorStop(1, "rgba(5,7,12,0)");
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, W, H * 0.62);

  // Bottom scrim for the pillar chip.
  const bottomScrim = ctx.createLinearGradient(0, H - 240, 0, H);
  bottomScrim.addColorStop(0, "rgba(5,7,12,0)");
  bottomScrim.addColorStop(1, "rgba(5,7,12,0.6)");
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, H - 240, W, 240);

  const family = resolveFontFamily();
  try {
    await (document as any).fonts?.load?.(`900 100px ${family.split(",")[0]}`);
  } catch {
    /* font already loaded or unsupported — draw with fallback */
  }

  drawHeadline(ctx, options.headline, family);
  if (options.chip) drawChip(ctx, options.chip, family);

  return canvas.toDataURL("image/jpeg", 0.9);
}

/**
 * Re-encode at lower dimensions/quality when the composed JPEG would be
 * too large for demo-mode localStorage (returns input unchanged otherwise).
 */
export async function shrinkIfLarge(dataUrl: string, maxChars = 550_000): Promise<string> {
  if (dataUrl.length <= maxChars) return dataUrl;
  try {
    const img = await loadImage(dataUrl);
    const scale = Math.min(1, 900 / (img.naturalWidth || 900));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round((img.naturalWidth || 900) * scale);
    canvas.height = Math.round((img.naturalHeight || 900) * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const out = canvas.toDataURL("image/jpeg", 0.8);
    return out.length < dataUrl.length ? out : dataUrl;
  } catch {
    return dataUrl;
  }
}
