// ---------------------------------------------------------------------------
// Storage for AI-generated post cover images + a URL→bytes reader shared by
// the LinkedIn upload path (handles both public https URLs and demo-mode
// data: URLs, which have no storage bucket behind them).
// ---------------------------------------------------------------------------

import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "post-images";

const READ_TIMEOUT_MS = 20000;

/**
 * Persist a generated image (base64) to the public bucket and return its
 * public URL with a cache-busting suffix, so a regenerated image shows up
 * immediately in the browser instead of the cached previous version.
 * Returns null when storage isn't configured or the upload fails.
 */
export async function savePostImage(
  userId: string,
  draftId: string,
  base64: string,
  mimeType: string
): Promise<string | null> {
  const admin = createAdminClient();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!admin || !supabaseUrl) return null;

  const ext = /jpe?g/i.test(mimeType) ? "jpg" : /webp/i.test(mimeType) ? "webp" : "png";
  const path = `${userId}/${draftId}.${ext}`;

  try {
    const { error } = await admin.storage
      .from(BUCKET)
      .upload(path, Buffer.from(base64, "base64"), {
        contentType: mimeType,
        upsert: true,
      });
    if (error) {
      console.error("post image upload failed:", error.message);
      return null;
    }
    return `${supabaseUrl}/storage/v1/object/public/${BUCKET}/${path}?v=${Date.now()}`;
  } catch (e: any) {
    console.error("post image upload error:", e?.message || e);
    return null;
  }
}

export interface ImageAsset {
  bytes: Buffer;
  mimeType: string;
}

/**
 * Read an image into bytes for upload to LinkedIn. Supports:
 *  - data: URLs (demo mode stores small JPEGs inline in localStorage)
 *  - https URLs  (public Supabase storage objects)
 * Returns null on any failure — callers degrade to a text-only post.
 */
export async function fetchImageAsset(url: string): Promise<ImageAsset | null> {
  try {
    if (url.startsWith("data:")) {
      const m = url.match(/^data:([^;,]+);base64,([\s\S]*)$/);
      if (!m) return null;
      const bytes = Buffer.from(m[2], "base64");
      if (bytes.length === 0) return null;
      return { bytes, mimeType: m[1] };
    }

    const res = await fetch(url, {
      cache: "no-store",
      signal:
        typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
          ? AbortSignal.timeout(READ_TIMEOUT_MS)
          : undefined,
    });
    if (!res.ok) {
      console.error(`cover image fetch failed (HTTP ${res.status}): ${url.slice(0, 160)}`);
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0) return null;
    const mime = (res.headers.get("content-type") || "").split(";")[0].trim();
    return { bytes: buf, mimeType: /^image\//.test(mime) ? mime : "image/png" };
  } catch (e: any) {
    console.error("cover image read failed:", e?.message || e);
    return null;
  }
}
