import { createHash, createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { fetchImageAsset } from "@/lib/images";
import { withRetry, HttpError } from "@/lib/retry";

/**
 * Retry policy for LinkedIn READS (stats endpoints). One quick retry,
 * only for genuinely transient conditions:
 *   - network errors (fetch never reached LinkedIn), or
 *   - HTTP 5xx (LinkedIn had a server-side blip).
 * Never on 429 (the daily free-tier budget — retrying burns quota) and
 * never on 403/401 (permission problems are final until re-auth).
 * Publishes are NOT retried here on purpose: the queue's DB claim
 * (migration 007) owns write retries, so a transport retry can never
 * double-post.
 */
const READ_RETRY = {
  retries: 1,
  baseDelayMs: 400,
  shouldRetry: (e: unknown) =>
    e instanceof HttpError ? e.status >= 500 : true, // non-HttpError = network
} as const;

/**
 * Official LinkedIn integration: OAuth connect, publishing, and post
 * statistics. Everything here runs server-side — access tokens are
 * AES-256-GCM encrypted before they touch the database and are never
 * sent to the browser.
 *
 * API notes (verified against Microsoft Learn, Dec 2026):
 * - Posts are created with POST /rest/posts (Posts API, replaces ugcPosts).
 *   The new post URN comes back in the `x-restli-id` response header.
 * - LinkedIn access tokens last ~60 days and there are NO refresh tokens,
 *   so `token_expires_at` drives the "reconnect" UX.
 * - Post statistics come from /rest/memberCreatorPostAnalytics, which
 *   needs the restricted `r_member_postAnalytics` permission. When LinkedIn
 *   has not granted it, stats fetches fail and we degrade to honest zeros.
 * - LinkedIn does not implement PKCE (its token endpoint rejects
 *   `code_verifier`), so the flow uses a random `state` + client secret.
 */

/** Monthly API version — bump periodically (YYYYMM). */
export const LINKEDIN_API_VERSION = "202610";

const API_BASE = "https://api.linkedin.com";
const AUTH_BASE = "https://www.linkedin.com/oauth/v2";
const COOKIE_PATH = "/api/integrations/linkedin";

/**
 * Scope ladder: we ask for everything first; if LinkedIn answers
 * `unauthorized_scope` the callback drops one level and retries, so an
 * app missing a product still connects (publishing and/or stats degrade
 * honestly instead of failing outright).
 *   4 = signin + publish + post statistics + account statistics
 *       (r_member_postAnalytics + r_member_profileAnalytics)
 *   3 = signin + publish + post statistics
 *   2 = signin + publish
 *   1 = signin only
 */
export const SCOPE_LEVELS: Record<string, string[]> = {
  "4": [
    "openid",
    "profile",
    "email",
    "w_member_social",
    "r_member_postAnalytics",
    "r_member_profileAnalytics",
  ],
  "3": ["openid", "profile", "email", "w_member_social", "r_member_postAnalytics"],
  "2": ["openid", "profile", "email", "w_member_social"],
  "1": ["openid", "profile", "email"],
};

export function scopeLevel(value: string | null | undefined): string {
  return value === "4" || value === "3" || value === "2" || value === "1" ? value : "4";
}

export function downgradeScopeLevel(level: string): string | null {
  if (level === "4") return "3";
  if (level === "3") return "2";
  if (level === "2") return "1";
  return null;
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export function isLinkedInConfigured(): boolean {
  return Boolean(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET);
}

/**
 * The exact URI registered in the LinkedIn app. Env var wins; otherwise it
 * is derived from the incoming request so local dev and production both
 * work without configuration.
 */
export function getRedirectUri(req?: Request): string {
  const explicit = process.env.LINKEDIN_REDIRECT_URI;
  if (explicit) return explicit.replace(/\/$/, "");
  const origin = req ? requestOrigin(req) : "";
  return `${origin}${COOKIE_PATH}/callback`;
}

function requestOrigin(req: Request): string {
  const url = new URL(req.url);
  const proto =
    req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "") || "https";
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || url.host;
  return `${proto}://${host}`;
}

// ---------------------------------------------------------------------------
// Token encryption (AES-256-GCM, key derived from the client secret)
// ---------------------------------------------------------------------------

function encryptionKey(): Buffer | null {
  const secret = process.env.LINKEDIN_CLIENT_SECRET;
  if (!secret) return null;
  return createHash("sha256").update(secret).digest();
}

export function encryptToken(plain: string): string {
  const key = encryptionKey();
  if (!key) throw new Error("LINKEDIN_CLIENT_SECRET is not configured");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${ciphertext.toString("base64url")}`;
}

export function decryptToken(stored: string | null | undefined): string | null {
  if (!stored || !stored.startsWith("v1.")) return null;
  const key = encryptionKey();
  if (!key) return null;
  try {
    const [, ivB64, tagB64, dataB64] = stored.split(".");
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// OAuth helpers
// ---------------------------------------------------------------------------

export function generateState(): string {
  return randomBytes(24).toString("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function buildAuthUrl(opts: { level: string; state: string; redirectUri: string }): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: process.env.LINKEDIN_CLIENT_ID || "",
    redirect_uri: opts.redirectUri,
    scope: (SCOPE_LEVELS[scopeLevel(opts.level)] || SCOPE_LEVELS["4"]).join(" "),
    state: opts.state,
  });
  return `${AUTH_BASE}/authorization?${params.toString()}`;
}

export interface TokenResult {
  accessToken: string;
  expiresIn: number;
  grantedScopes: string[];
}

export async function exchangeCode(opts: {
  code: string;
  redirectUri: string;
}): Promise<TokenResult> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: opts.code,
    client_id: process.env.LINKEDIN_CLIENT_ID || "",
    client_secret: process.env.LINKEDIN_CLIENT_SECRET || "",
    redirect_uri: opts.redirectUri,
  });
  const res = await fetch(`${AUTH_BASE}/accessToken`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    throw new Error(
      String(json.error_description || json.error || `Token exchange failed (HTTP ${res.status})`).slice(0, 200)
    );
  }
  return {
    accessToken: String(json.access_token),
    expiresIn: Number(json.expires_in) || 60 * 24 * 3600,
    grantedScopes: String(json.scope || "")
      .split(/[\s,]+/)
      .filter(Boolean),
  };
}

export interface LinkedInProfile {
  sub: string;
  name: string | null;
  picture: string | null;
  email: string | null;
}

export async function fetchUserInfo(accessToken: string): Promise<LinkedInProfile> {
  const res = await fetch(`${API_BASE}/v2/userinfo`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`LinkedIn profile request failed (HTTP ${res.status})`);
  }
  const d: any = await res.json();
  if (!d?.sub) throw new Error("LinkedIn did not return a profile id.");
  return {
    sub: String(d.sub),
    name: d.name ? String(d.name) : null,
    picture: d.picture ? String(d.picture) : null,
    email: d.email ? String(d.email) : null,
  };
}

// ---------------------------------------------------------------------------
// Integration row access
// ---------------------------------------------------------------------------

async function db() {
  // Service-role client when available (cron runs without cookies);
  // otherwise the signed-in user's RLS-scoped client.
  return createAdminClient() ?? (await createClient());
}

export async function getLinkedInIntegration(userId: string) {
  const supabase = await db();
  const { data } = await supabase
    .from("integrations")
    .select("*")
    .eq("user_id", userId)
    .eq("provider", "linkedin")
    .limit(1);
  return (data && data[0]) || null;
}

export interface LinkedInStatus {
  configured: boolean;
  connected: boolean;
  tokenExpired: boolean;
  tokenExpiresAt: string | null;
  daysUntilExpiry: number | null;
  connectedAt: string | null;
  scopes: string[];
  publishEnabled: boolean;
  statsEnabled: boolean;
  /** Lifetime followers / profile analytics (r_member_profileAnalytics). */
  profileAnalyticsEnabled: boolean;
  accountId: string | null;
  profile: { name: string | null; picture: string | null; email: string | null };
}

export async function getLinkedInStatus(userId: string): Promise<LinkedInStatus> {
  const row = await getLinkedInIntegration(userId);
  const configured = isLinkedInConfigured();
  if (!row) {
    return {
      configured,
      connected: false,
      tokenExpired: false,
      tokenExpiresAt: null,
      daysUntilExpiry: null,
      connectedAt: null,
      scopes: [],
      publishEnabled: false,
      statsEnabled: false,
      profileAnalyticsEnabled: false,
      accountId: null,
      profile: { name: null, picture: null, email: null },
    };
  }

  const tokenExpired = Boolean(
    row.token_expires_at && new Date(row.token_expires_at).getTime() <= Date.now()
  );
  const daysUntilExpiry = row.token_expires_at
    ? Math.max(
        0,
        Math.ceil((new Date(row.token_expires_at).getTime() - Date.now()) / 86_400_000)
      )
    : null;
  const scopes: string[] = Array.isArray(row.scopes) ? row.scopes : [];
  const connected = Boolean(row.is_active);

  return {
    configured,
    connected,
    tokenExpired,
    tokenExpiresAt: row.token_expires_at || null,
    daysUntilExpiry,
    connectedAt: row.connected_at || null,
    scopes,
    publishEnabled: connected && !tokenExpired && scopes.includes("w_member_social"),
    statsEnabled: connected && !tokenExpired && scopes.includes("r_member_postAnalytics"),
    profileAnalyticsEnabled:
      connected && !tokenExpired && scopes.includes("r_member_profileAnalytics"),
    accountId: row.provider_account_id || null,
    profile: {
      name: row.profile_name || null,
      picture: row.profile_picture_url || null,
      email: row.profile_email || null,
    },
  };
}

export interface LinkedInConnection {
  connected: boolean;
  token?: string;
  accountId?: string;
  error?: string;
}

/** Resolved, ready-to-use connection for publishing. */
export async function getLinkedInConnection(userId: string): Promise<LinkedInConnection> {
  const row = await getLinkedInIntegration(userId);
  if (!row || !row.is_active) {
    return { connected: false, error: "LinkedIn is not connected. Connect it on the Integrations page." };
  }
  if (row.token_expires_at && new Date(row.token_expires_at).getTime() <= Date.now()) {
    return { connected: false, error: "Your LinkedIn session expired. Reconnect on the Integrations page." };
  }
  const token = decryptToken(row.access_token_encrypted);
  if (!token) {
    return { connected: false, error: "Stored LinkedIn credentials could not be read. Reconnect on the Integrations page." };
  }
  if (!row.provider_account_id) {
    return { connected: false, error: "LinkedIn account id is missing. Reconnect on the Integrations page." };
  }
  return { connected: true, token, accountId: String(row.provider_account_id) };
}

// ---------------------------------------------------------------------------
// Publishing
// ---------------------------------------------------------------------------

export interface LinkedInPublishResult {
  success: boolean;
  postId?: string;
  url?: string;
  error?: string;
  /** True only when the cover image actually made it onto the post. */
  imageAttached?: boolean;
}

export interface LinkedInImageAttachment {
  /** Public https URL or a demo-mode data: URL. */
  url: string;
  altText?: string;
}

export function postUrlFor(urn: string): string {
  return `https://www.linkedin.com/feed/update/${urn}/`;
}

async function readError(res: Response): Promise<string> {
  let detail = "";
  try {
    const text = await res.text();
    try {
      const json = JSON.parse(text);
      detail =
        json?.message ||
        json?.error_description ||
        json?.error ||
        (Array.isArray(json?.detail) ? json.detail.map((d: any) => d?.message || d?.code || "").join("; ") : "") ||
        text;
    } catch {
      detail = text;
    }
  } catch {
    /* ignore body read failures */
  }
  return String(detail || res.statusText || `HTTP ${res.status}`).replace(/\s+/g, " ").slice(0, 300);
}

/**
 * Upload a cover image through LinkedIn's official Images API:
 *   1. POST /rest/images?action=initializeUpload → { uploadUrl, image URN }
 *   2. PUT the binary to the returned uploadUrl
 * Returns the image URN, or null on any failure (callers then publish
 * text-only — an image problem must never block the post).
 */
async function uploadLinkedInImage(
  accessToken: string,
  owner: string,
  url: string
): Promise<string | null> {
  try {
    const asset = await fetchImageAsset(url);
    if (!asset) return null;

    const res = await fetch(`${API_BASE}/rest/images?action=initializeUpload`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "LinkedIn-Version": LINKEDIN_API_VERSION,
        "X-Restli-Protocol-Version": "2.0.0",
      },
      body: JSON.stringify({
        initializeUploadRequest: {
          owner,
          recipes: ["urn:li:digitalmediaRecipe:feedshare-image"],
        },
      }),
      cache: "no-store",
      signal:
        typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
          ? AbortSignal.timeout(30000)
          : undefined,
    });
    if (!res.ok) {
      console.error(`LinkedIn initializeUpload ${res.status}: ${await readError(res)}`);
      return null;
    }
    const init: any = await res.json().catch(() => null);
    const uploadUrl: string | undefined = init?.uploadUrl || init?.value?.uploadUrl;
    const imageUrn: string | undefined = init?.image || init?.value?.image || init?.value?.id;
    if (!uploadUrl || !imageUrn) {
      console.error("LinkedIn initializeUpload returned no uploadUrl/image urn");
      return null;
    }

    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": asset.mimeType },
      body: new Uint8Array(asset.bytes),
      signal:
        typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
          ? AbortSignal.timeout(30000)
          : undefined,
    });
    if (!putRes.ok) {
      console.error(`LinkedIn image binary upload ${putRes.status}: ${await readError(putRes)}`);
      return null;
    }
    return String(imageUrn);
  } catch (e: any) {
    console.error("LinkedIn image upload failed:", e?.message || e);
    return null;
  }
}

/**
 * Publish a post to the member's own feed. Primary path is the
 * Posts API (/rest/posts); when an image is supplied it goes through the
 * Images API first and is attached via `content.media`. If LinkedIn
 * rejects the image variant (or the image upload fails) the post still
 * goes out text-only; on non-auth failures it also retries once through
 * the legacy /v2/ugcPosts endpoint before giving up.
 */
export async function publishToLinkedIn(
  accessToken: string,
  authorUrn: string,
  text: string,
  image?: LinkedInImageAttachment | null
): Promise<LinkedInPublishResult> {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
    "LinkedIn-Version": LINKEDIN_API_VERSION,
    "X-Restli-Protocol-Version": "2.0.0",
  };

  // --- Cover image: initializeUpload → PUT → content.media.id ---
  let imageUrn: string | null = null;
  if (image?.url) {
    imageUrn = await uploadLinkedInImage(accessToken, authorUrn, image.url);
  }
  const altText = (
    image?.altText ||
    text.split("\n").find((l) => l.trim()) ||
    "Post cover image"
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 500);

  const postsBody = (withImage: boolean) => ({
    author: authorUrn,
    commentary: text,
    visibility: "PUBLIC",
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
    ...(withImage && imageUrn
      ? { content: { media: { id: imageUrn, altText } } }
      : {}),
  });

  // --- Primary: Posts API (image first, then a text-only retry) ---
  let primaryError = "";
  for (const withImage of imageUrn ? [true, false] : [false]) {
    try {
      const res = await fetch(`${API_BASE}/rest/posts`, {
        method: "POST",
        headers,
        body: JSON.stringify(postsBody(withImage)),
      });
      if (res.ok) {
        const urn = res.headers.get("x-restli-id");
        if (urn)
          return {
            success: true,
            postId: urn,
            url: postUrlFor(urn),
            imageAttached: Boolean(withImage && imageUrn),
          };
        return {
          success: false,
          error: "LinkedIn accepted the post but returned no post id. Check your feed — it may be live.",
        };
      }
      primaryError = await readError(res);
      // Auth/permission problems will fail identically on the legacy path.
      if (res.status === 401 || res.status === 403) {
        return { success: false, error: `LinkedIn refused to publish: ${primaryError}` };
      }
      if (withImage) {
        console.error(`LinkedIn rejected the image variant, retrying text-only: ${primaryError}`);
      }
    } catch (e: any) {
      primaryError = e?.message || "Network error";
    }
  }

  // --- Fallback: legacy ugcPosts API ---
  try {
    const res = await fetch(`${API_BASE}/v2/ugcPosts`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        author: authorUrn,
        lifecycleState: "PUBLISHED",
        specificContent: {
          "com.linkedin.ugc.ShareContent": {
            shareCommentary: { text },
            shareMediaCategory: "NONE",
          },
        },
        visibility: { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" },
      }),
    });
    if (res.ok) {
      const json: any = await res.json().catch(() => null);
      const urn = json?.id || res.headers.get("x-restli-id");
      if (urn) return { success: true, postId: urn, url: postUrlFor(String(urn)) };
      return {
        success: false,
        error: "LinkedIn accepted the post but returned no post id. Check your feed — it may be live.",
      };
    }
    const fallbackError = await readError(res);
    if (res.status === 401 || res.status === 403) {
      return { success: false, error: `LinkedIn refused to publish: ${fallbackError}` };
    }
    return {
      success: false,
      error: `LinkedIn publish failed: ${primaryError} / legacy path: ${fallbackError}`,
    };
  } catch (e: any) {
    return {
      success: false,
      error: `LinkedIn publish failed: ${primaryError} / legacy path: ${e?.message || "network error"}`,
    };
  }
}

// ---------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------

export interface LinkedInPostStats {
  impressions: number;
  reactions: number;
  comments: number;
  reposts: number;
}

const STAT_METRICS = [
  ["IMPRESSION", "impressions"],
  ["REACTION", "reactions"],
  ["COMMENT", "comments"],
  ["RESHARE", "reposts"],
] as const;

/**
 * Per-post lifetime statistics via memberCreatorPostAnalytics.
 * Requires the restricted `r_member_postAnalytics` permission — throws
 * (with the HTTP status) when LinkedIn has not granted it so callers can
 * degrade to honest zeros instead of inventing numbers.
 */
export async function fetchPostStats(
  accessToken: string,
  postUrn: string
): Promise<LinkedInPostStats> {
  const urnType = postUrn.includes(":ugcPost:") ? "ugc" : "share";
  const entity = `(${urnType}:${encodeURIComponent(postUrn)})`;

  const results = await Promise.all(
    STAT_METRICS.map(async ([metric, key]) => {
      const url =
        `${API_BASE}/rest/memberCreatorPostAnalytics` +
        `?q=entity&entity=${entity}&queryType=${metric}&aggregation=TOTAL`;
      const res = await withRetry(
        async () => {
          const r = await fetch(url, {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "LinkedIn-Version": LINKEDIN_API_VERSION,
              "X-Restli-Protocol-Version": "2.0.0",
            },
          });
          // 5xx → throw for one backoff retry; every other status returns
          // so the original error shape below is preserved.
          if (r.status >= 500) {
            throw new HttpError(r.status, `statistics ${metric} failed (HTTP ${r.status})`);
          }
          return r;
        },
        { ...READ_RETRY, label: `linkedin.postStats.${metric}` }
      );
      if (!res.ok) {
        const err: any = new Error(`statistics ${metric} failed (HTTP ${res.status})`);
        err.status = res.status;
        throw err;
      }
      const json: any = await res.json().catch(() => ({}));
      const count = Array.isArray(json?.elements) ? Number(json.elements[0]?.count) || 0 : 0;
      return [key, count] as const;
    })
  );

  const stats: LinkedInPostStats = { impressions: 0, reactions: 0, comments: 0, reposts: 0 };
  for (const [key, count] of results) stats[key] = count;
  return stats;
}

const STATS_THROTTLE_MS = 6 * 60 * 60 * 1000; // at most one refresh per post per 6 h
const STATS_MAX_POSTS = 10; // per refresh, to stay inside serverless time limits
// Free tier ≈100 calls/member/day: each refreshed post costs 4 metric calls,
// and account snapshots (13 calls incl. daily series, 4×/day) reserve the
// other ~52. This cap makes the per-post refresh yield when the day's budget
// is spent instead of burning quota the account statistics need.
const STATS_DAILY_BUDGET_CALLS = 45;

/**
 * Refresh per-post statistics from LinkedIn (best-effort, throttled).
 * Only writes rows LinkedIn actually returned — a missing grant leaves
 * the dashboard on its honest zeros. Safe to call concurrently: the
 * unique index on post_analytics(published_post_id) makes upserts atomic.
 */
export async function refreshLinkedInStats(
  userId: string
): Promise<{ refreshed: number; skipped?: string }> {
  try {
    const conn = await getLinkedInConnection(userId);
    if (!conn.connected) return { refreshed: 0, skipped: "not_connected" };

    const row = await getLinkedInIntegration(userId);
    const scopes: string[] = Array.isArray(row?.scopes) ? row.scopes : [];
    if (!scopes.includes("r_member_postAnalytics")) {
      return { refreshed: 0, skipped: "no_statistics_permission" };
    }

    const supabase = await db();
    const { data: posts } = await supabase
      .from("published_posts")
      .select("id, linkedin_post_id")
      .eq("user_id", userId)
      .not("linkedin_post_id", "is", null)
      .order("published_at", { ascending: false })
      .limit(STATS_MAX_POSTS);
    if (!posts || posts.length === 0) return { refreshed: 0, skipped: "no_linkedin_posts" };

    const { data: existing } = await supabase
      .from("post_analytics")
      .select("published_post_id, fetched_at")
      .eq("user_id", userId);
    const fetchedAt = new Map(
      (existing || []).map((r: any) => [r.published_post_id, r.fetched_at])
    );
    const now = Date.now();
    const stale = posts.filter((p: any) => {
      const at = fetchedAt.get(p.id);
      return !at || now - new Date(at).getTime() > STATS_THROTTLE_MS;
    });
    if (stale.length === 0) return { refreshed: 0, skipped: "fresh" };

    // Respect the daily free-tier budget: count post refreshes in the last
    // 24 h (each writes one post_analytics row = 4 API calls) and only
    // refresh as many stale posts as today's remaining budget allows.
    const dayAgo = now - 86_400_000;
    const refreshedLast24h = (existing || []).filter(
      (r: any) => r.fetched_at && new Date(r.fetched_at).getTime() > dayAgo
    ).length;
    const budgetPosts = Math.max(
      0,
      Math.floor((STATS_DAILY_BUDGET_CALLS - refreshedLast24h * 4) / 4)
    );
    const queue = stale.slice(0, Math.min(STATS_MAX_POSTS, budgetPosts));
    if (queue.length === 0) return { refreshed: 0, skipped: "daily_budget" };

    let refreshed = 0;
    for (const post of queue) {
      try {
        const stats = await fetchPostStats(conn.token!, String(post.linkedin_post_id));
        const engagement = stats.reactions + stats.comments + stats.reposts;
        const { error } = await supabase.from("post_analytics").upsert(
          {
            user_id: userId,
            published_post_id: post.id,
            impressions: stats.impressions,
            reactions: stats.reactions,
            comments: stats.comments,
            reposts: stats.reposts,
            engagement_rate:
              stats.impressions > 0
                ? Number((engagement / stats.impressions).toFixed(4))
                : 0,
            follower_growth: 0,
            fetched_at: new Date().toISOString(),
            data_source: "linkedin",
            is_available: true,
          },
          { onConflict: "published_post_id" }
        );
        if (!error) refreshed++;
      } catch {
        // One post failing (e.g. deleted on LinkedIn) must not block the rest.
      }
    }
    return { refreshed };
  } catch (e: any) {
    return { refreshed: 0, skipped: String(e?.message || "error").slice(0, 120) };
  }
}

// ---------------------------------------------------------------------------
// Account-level statistics (overall account numbers)
// ---------------------------------------------------------------------------

/**
 * Official account-wide statistics for the signed-in member:
 *
 *  - Lifetime follower count — GET /rest/memberFollowersCount?q=me
 *    (needs `r_member_profileAnalytics`; response: elements[0].memberFollowersCount)
 *  - All-time totals across EVERY post on the profile —
 *    GET /rest/memberCreatorPostAnalytics?q=me&queryType=…&aggregation=TOTAL
 *    (needs `r_member_postAnalytics`; response: elements[0].count)
 *
 * Both are fetched in one parallel batch and each metric records its own
 * availability, so a missing grant locks only that number — zeros are never
 * invented. LinkedIn's free tier allows ~100 calls/member/day, so snapshots
 * are cached in integrations.stats_cache and refreshed at most every
 * ACCOUNT_STATS_TTL_MS (manual refreshes have their own short cooldown).
 */
export const ACCOUNT_STATS_TTL_MS = 6 * 60 * 60 * 1000; // 6 h between automatic refreshes
const ACCOUNT_STATS_FORCE_COOLDOWN_MS = 10 * 60 * 1000; // manual refresh at most every 10 min

/** [LinkedIn queryType, local key] — account-wide lifetime totals. */
export const ACCOUNT_METRICS = [
  ["IMPRESSION", "impressions"],
  ["REACTION", "reactions"],
  ["COMMENT", "comments"],
  ["RESHARE", "reposts"],
  ["MEMBERS_REACHED", "reached"],
  ["LINK_CLICKS", "linkClicks"],
  ["POST_SAVE", "saves"],
  ["POST_SEND", "sends"],
  ["FOLLOWER_GAINED_FROM_CONTENT", "followersGained"],
  ["PROFILE_VIEW_FROM_CONTENT", "profileViewsFromContent"],
] as const;

export type AccountMetricKey = (typeof ACCOUNT_METRICS)[number][1];

export interface LinkedInAccountStats {
  /** Lifetime follower count, or null when LinkedIn did not allow it. */
  followers: number | null;
  /** Account-wide lifetime totals; a missing key means unavailable. */
  totals: Partial<Record<AccountMetricKey, number>>;
  /** Daily impressions across ALL posts — last 30 days (real chart data). */
  daily: Array<{ date: string; value: number }>;
  /** Daily follower count — last 30 days (real chart data). */
  followersDaily: Array<{ date: string; value: number }>;
  /** Per-source failure reasons (http_403, missing_permission, network_error…). */
  unavailable: Record<string, string>;
  fetchedAt: string;
}

async function linkedinGet(
  token: string,
  path: string
): Promise<{ ok: boolean; status: number; json: any }> {
  try {
    return await withRetry(
      async () => {
        const res = await fetch(`${API_BASE}${path}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            "LinkedIn-Version": LINKEDIN_API_VERSION,
            "X-Restli-Protocol-Version": "2.0.0",
          },
          cache: "no-store",
          signal:
            typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
              ? AbortSignal.timeout(20000)
              : undefined,
        });
        // 5xx → one backoff retry; 429/4xx return as-is (final: quota or
        // permission — retrying only burns the daily call budget).
        if (res.status >= 500) {
          throw new HttpError(res.status, `linkedin HTTP ${res.status}`);
        }
        const json = res.ok ? await res.json().catch(() => ({})) : {};
        return { ok: res.ok, status: res.status, json };
      },
      { ...READ_RETRY, label: "linkedin.accountStats" }
    );
  } catch (e: any) {
    // Contract unchanged: callers always get ok:false + a reason string.
    return {
      ok: false,
      status: e instanceof HttpError ? e.status : 0,
      json: { message: e?.message || "network_error" },
    };
  }
}

function failureReason(status: number): string {
  return status > 0 ? `http_${status}` : "network_error";
}

function readCount(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Rest.li date object {year,month,day} → "YYYY-MM-DD". */
function restliDate(iso: { year?: number; month?: number; day?: number } | null | undefined): string | null {
  if (!iso || iso.year == null || iso.month == null || iso.day == null) return null;
  return `${iso.year}-${String(iso.month).padStart(2, "0")}-${String(iso.day).padStart(2, "0")}`;
}

/**
 * `(start:(year:Y,month:M,day:D),end:(…))` covering the last `days` days.
 * `end` is exclusive in both analytics endpoints, so it is tomorrow.
 */
function restliDateRange(days: number): string {
  const fmt = (d: Date) =>
    `year:${d.getFullYear()},month:${d.getMonth() + 1},day:${d.getDate()}`;
  const end = new Date();
  end.setDate(end.getDate() + 1);
  const start = new Date();
  start.setDate(start.getDate() - days);
  return `(start:(${fmt(start)}),end:(${fmt(end)}))`;
}

/** elements[] with per-day dateRange buckets → sorted [{date, value}]. */
function parseDailySeries(
  json: any,
  pick: (el: any) => unknown
): Array<{ date: string; value: number }> {
  if (!Array.isArray(json?.elements)) return [];
  const out: Array<{ date: string; value: number }> = [];
  for (const el of json.elements) {
    const date = restliDate(el?.dateRange?.start);
    const value = readCount(pick(el));
    if (date && value !== null) out.push({ date, value });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Fetch the account-wide snapshot. `wantFollowers` / `wantTotals` let the
 * caller skip endpoint groups whose scope was not granted (saves quota —
 * the free tier is ~100 calls/member/day) while still recording an honest
 * per-metric reason.
 */
export async function fetchAccountStats(
  accessToken: string,
  opts: { wantFollowers?: boolean; wantTotals?: boolean } = {}
): Promise<LinkedInAccountStats> {
  const wantFollowers = opts.wantFollowers !== false;
  const wantTotals = opts.wantTotals !== false;
  const unavailable: Record<string, string> = {};
  const totals: Partial<Record<AccountMetricKey, number>> = {};
  let followers: number | null = null;

  const jobs: Promise<{ ok: boolean; status: number; json: any }>[] = [];
  if (wantFollowers) jobs.push(linkedinGet(accessToken, "/rest/memberFollowersCount?q=me"));
  if (wantTotals) {
    for (const [queryType] of ACCOUNT_METRICS) {
      jobs.push(
        linkedinGet(
          accessToken,
          `/rest/memberCreatorPostAnalytics?q=me&queryType=${queryType}&aggregation=TOTAL`
        )
      );
    }
  }
  // Two extra daily-series calls (same scopes, same snapshot) so the
  // Analytics page can draw REAL 30-day charts instead of placeholder zeros.
  const range = restliDateRange(30);
  const dailyIdx = jobs.length;
  if (wantTotals) {
    jobs.push(
      linkedinGet(
        accessToken,
        `/rest/memberCreatorPostAnalytics?q=me&queryType=IMPRESSION&aggregation=DAILY&dateRange=${range}`
      )
    );
  }
  const followersDailyIdx = jobs.length;
  if (wantFollowers) {
    jobs.push(
      linkedinGet(accessToken, `/rest/memberFollowersCount?q=dateRange&dateRange=${range}`)
    );
  }
  const results = await Promise.all(jobs);
  let i = 0;

  const daily: Array<{ date: string; value: number }> = [];
  const followersDaily: Array<{ date: string; value: number }> = [];

  if (!wantFollowers) {
    unavailable.followers = "missing_permission";
  } else {
    const r = results[i++];
    if (r.ok) {
      followers = readCount(r.json?.elements?.[0]?.memberFollowersCount ?? r.json?.memberFollowersCount);
      if (followers === null) unavailable.followers = "unexpected_response";
    } else {
      unavailable.followers = failureReason(r.status);
    }
  }

  if (!wantTotals) {
    for (const [, key] of ACCOUNT_METRICS) unavailable[key] = "missing_permission";
  } else {
    for (const [, key] of ACCOUNT_METRICS) {
      const r = results[i++];
      if (r.ok) {
        const n = readCount(r.json?.elements?.[0]?.count);
        if (n === null) unavailable[key] = "unexpected_response";
        else totals[key] = n;
      } else {
        unavailable[key] = failureReason(r.status);
      }
    }
  }

  // Daily series — chart data only; a failure locks the chart, never the
  // lifetime numbers above. An empty elements[] is a REAL answer (account
  // with no post history) and is not marked unavailable.
  if (wantTotals) {
    const r = results[dailyIdx];
    if (r.ok) {
      if (Array.isArray(r.json?.elements)) daily.push(...parseDailySeries(r.json, (el) => el?.count));
      else unavailable.daily = "unexpected_response";
    } else {
      unavailable.daily = failureReason(r.status);
    }
  } else {
    unavailable.daily = "missing_permission";
  }

  if (wantFollowers) {
    const r = results[followersDailyIdx];
    if (r.ok) {
      if (Array.isArray(r.json?.elements))
        followersDaily.push(...parseDailySeries(r.json, (el) => el?.memberFollowersCount));
      else unavailable.followersDaily = "unexpected_response";
    } else {
      unavailable.followersDaily = failureReason(r.status);
    }
  } else {
    unavailable.followersDaily = "missing_permission";
  }

  return {
    followers,
    totals,
    daily,
    followersDaily,
    unavailable,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Refresh the cached account snapshot (best-effort, throttled).
 * Returns why it did nothing when applicable so callers can stay honest:
 *   not_connected / token_expired / no_statistics_permission / fresh /
 *   token_unreadable / db_error / network_error
 * Safe to call concurrently — writes are a single row update.
 */
export async function refreshAccountStats(
  userId: string,
  opts: { force?: boolean } = {}
): Promise<{ refreshed: boolean; skipped?: string }> {
  try {
    const row = await getLinkedInIntegration(userId);
    if (!row || !row.is_active) return { refreshed: false, skipped: "not_connected" };
    if (row.token_expires_at && new Date(row.token_expires_at).getTime() <= Date.now()) {
      return { refreshed: false, skipped: "token_expired" };
    }

    const scopes: string[] = Array.isArray(row.scopes) ? row.scopes : [];
    const wantFollowers = scopes.includes("r_member_profileAnalytics");
    const wantTotals = scopes.includes("r_member_postAnalytics");
    if (!wantFollowers && !wantTotals) {
      return { refreshed: false, skipped: "no_statistics_permission" };
    }

    const lastAt = row.stats_fetched_at ? new Date(row.stats_fetched_at).getTime() : 0;
    const cooldown = opts.force ? ACCOUNT_STATS_FORCE_COOLDOWN_MS : ACCOUNT_STATS_TTL_MS;
    if (lastAt && Date.now() - lastAt < cooldown) return { refreshed: false, skipped: "fresh" };

    const token = decryptToken(row.access_token_encrypted);
    if (!token) return { refreshed: false, skipped: "token_unreadable" };

    const stats = await fetchAccountStats(token, { wantFollowers, wantTotals });

    // Cache only real answers: at least one success, or failures that are a
    // stable permission verdict (401/403/missing scope). Transient problems
    // (network, 429 rate limit, 5xx) must NOT poison the snapshot for the
    // whole TTL — the next load retries them instead.
    const successes = (stats.followers !== null ? 1 : 0) + Object.keys(stats.totals).length;
    const stableVerdict = Object.values(stats.unavailable).every((r) =>
      ["missing_permission", "http_401", "http_403", "unexpected_response"].includes(r)
    );
    if (successes === 0 && !stableVerdict) {
      return { refreshed: false, skipped: "transient_error" };
    }

    const supabase = await db();
    const { error } = await supabase
      .from("integrations")
      .update({
        stats_cache: stats,
        stats_fetched_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId)
      .eq("provider", "linkedin");
    if (error) return { refreshed: false, skipped: "db_error" };
    return { refreshed: true };
  } catch (e: any) {
    return { refreshed: false, skipped: String(e?.message || "error").slice(0, 120) };
  }
}

export const LINKEDIN_COOKIE_PATH = COOKIE_PATH;
