import { demoFetch } from "@/lib/demo/api";

/**
 * Global search across research topics, drafts and ideas — shared by the
 * topbar search box and the ⌘K command palette so both always agree.
 * Returns up to 8 hits; callers debounce before calling.
 */
export type SearchHit = { type: "topic" | "draft" | "idea"; label: string; href: string };

export async function searchAll(query: string): Promise<SearchHit[]> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];

  const [topicsRes, draftsRes, ideasRes] = await Promise.all([
    demoFetch("/api/research?action=list", { cache: "no-store" }),
    demoFetch("/api/drafts?action=list", { cache: "no-store" }),
    demoFetch("/api/ideas?action=list&quick=1", { cache: "no-store" }),
  ]);
  const [topics, drafts, ideas] = await Promise.all([
    topicsRes.json(),
    draftsRes.json(),
    ideasRes.json(),
  ]);

  const results: SearchHit[] = [];
  for (const t of topics.topics || []) {
    if (t.title?.toLowerCase().includes(q))
      results.push({
        type: "topic",
        label: t.title,
        // Carry the query so Discover lands pre-filtered on the match.
        href: `/dashboard/discover?q=${encodeURIComponent(t.title)}`,
      });
  }
  for (const d of drafts.drafts || []) {
    if (d.status !== "rejected" && (d.title || d.body)?.toLowerCase().includes(q))
      results.push({
        type: "draft",
        label: d.title || String(d.body).slice(0, 80),
        href: `/dashboard/writer?q=${encodeURIComponent(d.title || String(d.body).slice(0, 80))}`,
      });
  }
  for (const i of ideas.ideas || []) {
    if (i.title?.toLowerCase().includes(q))
      results.push({
        type: "idea",
        label: i.title,
        href: `/dashboard/ideas?q=${encodeURIComponent(i.title)}`,
      });
  }
  return results.slice(0, 8);
}
