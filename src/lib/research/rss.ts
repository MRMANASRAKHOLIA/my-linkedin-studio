// ---------------------------------------------------------------------------
// Live research source — Google News RSS.
// Free, no API key, no rate-limit signup. Fetches real headlines for the
// user's content pillars and turns them into research topics.
// ---------------------------------------------------------------------------

export interface FetchedTopic {
  title: string;
  url: string;
  publisher: string;
  publishedAt: string;
  category: string;
  summary: string;
  whyTrending: string;
  evidence: Record<string, unknown>;
  claimType: "verified_fact" | "reported_claim" | "forecast" | "opinion";
}

/** Queries grouped by the content pillar they feed. */
const BASE_QUERIES: Array<{ query: string; category: string }> = [
  { query: "fintech UPI payments India", category: "FinTech & Quant" },
  { query: "SEBI RBI fintech regulation India", category: "FinTech & Quant" },
  { query: "AI artificial intelligence India", category: "Technology & AI" },
  { query: "software engineering AI coding jobs", category: "Technology & AI" },
  { query: "GIFT City IFSC Gujarat", category: "GIFT City" },
  { query: "startup funding India business", category: "Business & Analytics" },
  { query: "careers leadership management students", category: "Leadership & Building" },
];

/** Publishers that act as primary/official sources → stronger claim type. */
const OFFICIAL_SOURCES = [
  "sebi",
  "rbi",
  "pib",
  "press information bureau",
  "npci",
  "gift city",
  "mca",
  "meity",
  "reserve bank",
];

function timeoutSignal(ms: number): AbortSignal {
  // AbortSignal.timeout is available on Node 18+ / modern browsers.
  return typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
    ? AbortSignal.timeout(ms)
    : new AbortController().signal;
}

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  hellip: "…",
  middot: "·",
  bull: "•",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decodeXml(value: string): string {
  const once = value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => NAMED_ENTITIES[name.toLowerCase()] ?? m)
    .replace(/&amp;/g, "&")
    .trim();
  // Second pass handles double-encoded entities like &amp;nbsp;
  return once.replace(/&([a-z]+);/gi, (m, name) => NAMED_ENTITIES[name.toLowerCase()] ?? m).trim();
}

function tagValue(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? decodeXml(match[1]) : null;
}

function stripHtml(value: string): string {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Clean Google News headlines: drop trailing " - <url>" / " - site.com" noise. */
function cleanTitle(raw: string): string {
  let title = raw.replace(/\s+/g, " ").trim();
  // Trailing segment that contains a URL or bare domain
  title = title.replace(/\s+[-–—|]\s+(https?:\/\/\S+|www\.\S+|\S+\.(com|in|org|net|gov|io)\/?\S*)$/i, "");
  // Trailing " - Publisher" is useful context, keep it.
  return title.trim() || raw.trim();
}

/** Google News sometimes puts the site URL in <source> — normalise to a name. */
function cleanPublisher(raw: string): string {
  const value = raw.trim();
  if (!value) return "Google News";
  if (/^https?:\/\//i.test(value)) {
    try {
      return new URL(value).hostname.replace(/^www\./, "");
    } catch {
      return "Google News";
    }
  }
  return value;
}

async function fetchFeed(query: string): Promise<string> {
  const url =
    "https://news.google.com/rss/search?q=" +
    encodeURIComponent(query) +
    "&hl=en-IN&gl=IN&ceid=IN:en";

  const res = await fetch(url, {
    headers: { "User-Agent": "MyLinkedInStudio/1.0 (research feed)" },
    cache: "no-store",
    signal: timeoutSignal(9000),
  });
  if (!res.ok) throw new Error(`Google News RSS ${res.status} for "${query}"`);
  return res.text();
}

function parseFeed(xml: string, category: string, query: string): FetchedTopic[] {
  const items = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  const out: FetchedTopic[] = [];

  for (const raw of items) {
    const title = tagValue(raw, "title");
    const url = tagValue(raw, "link");
    if (!title || !url) continue;

    const publisher = cleanPublisher(tagValue(raw, "source") || "");
    const pubDate = tagValue(raw, "pubDate");
    const publishedAt = pubDate ? new Date(pubDate).toISOString() : new Date().toISOString();
    if (Number.isNaN(Date.parse(publishedAt))) continue;

    const description = stripHtml(tagValue(raw, "description") || "")
      .replace(/https?:\/\/\S+/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 400);
    const claimType: FetchedTopic["claimType"] = OFFICIAL_SOURCES.some((s) =>
      `${publisher} ${title}`.toLowerCase().includes(s)
    )
      ? "verified_fact"
      : "reported_claim";

    const cleanHeadline = cleanTitle(title);
    const descLower = (description || "").toLowerCase();
    const headLower = cleanHeadline.toLowerCase();
    // Google News descriptions are often just the headline repeated — detect
    // that and fall back to a structured one-liner instead of duplicating.
    const descriptionIsDuplicate =
      !description ||
      descLower === headLower ||
      descLower.startsWith(headLower.slice(0, Math.min(60, headLower.length)));
    const summaryText = descriptionIsDuplicate
      ? `${cleanHeadline} — reported by ${publisher} on ${new Date(
          publishedAt
        ).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}.`
      : description;

    out.push({
      title: cleanHeadline,
      url,
      publisher,
      publishedAt,
      category,
      summary: summaryText,
      whyTrending: `Fresh coverage from ${publisher} surfacing in Google News for “${query}”.`,
      evidence: { publisher, publishedAt, query, source: "Google News RSS" },
      claimType,
    });
  }
  return out;
}

/**
 * Fetch live headlines from Google News RSS for the given pillar names,
 * then dedupe. Never throws — returns whatever it managed to collect so the
 * app keeps working when offline or when Google News is unreachable.
 */
export async function fetchLiveTopics(pillars?: Array<{ name: string }>): Promise<FetchedTopic[]> {
  const queries = [...BASE_QUERIES];
  for (const p of pillars || []) {
    if (p?.name && !queries.some((q) => q.query.toLowerCase() === p.name.toLowerCase())) {
      queries.push({ query: p.name, category: p.name });
    }
  }

  const results = await Promise.allSettled(
    queries.map(async ({ query, category }) => {
      const xml = await fetchFeed(query);
      return parseFeed(xml, category, query);
    })
  );

  const seen = new Set<string>();
  const merged: FetchedTopic[] = [];

  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    for (const topic of r.value) {
      const key = topic.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(topic);
    }
    if (merged.length >= 30) break;
  }

  // Freshest first — Google News already ranks by relevance, we rank by date.
  merged.sort((a, b) => +new Date(b.publishedAt) - +new Date(a.publishedAt));
  return merged.slice(0, 24);
}
