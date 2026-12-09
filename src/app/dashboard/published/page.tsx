"use client";
import { demoFetch } from "@/lib/demo/api";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Link as LinkIcon,
  Loader2,
  RefreshCw,
  Copy,
  ExternalLink,
  Download,
  ChevronRight,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";

interface PostAnalytics {
  impressions: number;
  reactions: number;
  comments: number;
  reposts: number;
  engagementRate: number;
  fetchedAt: string | null;
  source: string;
  available: boolean;
}

interface Published {
  id: string;
  body: string | null;
  hashtags: string | null;
  linkedinUrl: string | null;
  linkedinPostId: string | null;
  status: string;
  publishedAt: string;
  pillar: string | null;
  approach: string | null;
  analytics: PostAnalytics | null;
}

export default function PublishedPage() {
  const [items, setItems] = useState<Published[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Published | null>(null);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    try {
      const res = await demoFetch("/api/published?action=list", { cache: "no-store" });
      const data = await res.json();
      setItems((data.posts || []).map((p: any) => ({
        id: p.id,
        body: p.body || null,
        hashtags: p.hashtags || null,
        linkedinUrl: p.linkedin_url,
        linkedinPostId: p.linkedin_post_id,
        status: p.status,
        publishedAt: p.published_at,
        pillar: p.pillar,
        approach: p.approach,
        analytics: p.analytics || null,
      })));
    } catch {
      toast({ variant: "destructive", title: "Failed", description: "Could not load published posts." });
    } finally {
      setLoading(false);
    }
  }

  function copyUrl(url: string | null) {
    if (!url) return;
    navigator.clipboard.writeText(url);
    toast({ title: "Copied", description: "Post URL copied to clipboard." });
  }

  function copyText(text: string | null) {
    if (!text) return;
    navigator.clipboard.writeText(text);
    toast({ title: "Copied", description: "Post text copied to clipboard." });
  }

  /** One-click CSV of everything on this page (real rows only, honest blanks). */
  function exportCsv() {
    if (!items.length) return;
    const ist = (iso: string) =>
      new Date(iso).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    const header = [
      "Published (IST)",
      "Pillar",
      "Approach",
      "Status",
      "Impressions",
      "Reactions",
      "Comments",
      "Reposts",
      "Engagement %",
      "LinkedIn URL",
      "Post text",
    ];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = items.map((p) => [
      ist(p.publishedAt),
      p.pillar || "",
      p.approach ? p.approach.replace(/_/g, " ") : "",
      p.status,
      p.analytics?.impressions ?? "",
      p.analytics?.reactions ?? "",
      p.analytics?.comments ?? "",
      p.analytics?.reposts ?? "",
      p.analytics?.engagementRate ?? "",
      p.linkedinUrl || "",
      p.body || "",
    ]);
    const csv = [header, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
    // BOM so Excel detects UTF-8; quoted fields keep newlines intact.
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `linkedin-studio-posts-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast({ title: "Exported", description: `${items.length} post${items.length === 1 ? "" : "s"} saved to CSV.` });
  }

  const a = selected?.analytics;
  const statsAvailable = Boolean(a && a.available);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Published Posts</h1>
          <p className="text-muted-foreground">Your published LinkedIn content and performance.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={exportCsv}
            disabled={items.length === 0}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-medium border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
            title="Export all posts with their stats as CSV"
          >
            <Download className="h-4 w-4" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>
          <button onClick={load} disabled={loading} aria-label="Refresh published posts" className="rounded-medium border border-input bg-background px-3 py-2 text-sm disabled:opacity-60">
            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <RefreshCw className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-input bg-background overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-input bg-muted/50 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              <th className="p-4">Post</th>
              <th className="p-4">Pillar</th>
              <th className="p-4">Approach</th>
              <th className="p-4">Published</th>
              <th className="p-4">Status</th>
              <th className="p-4">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-input">
            {loading && items.length === 0 ? (
              Array.from({ length: 4 }).map((_, i) => (
                <tr key={`sk-${i}`}>
                  {Array.from({ length: 6 }).map((__, c) => (
                    <td key={c} className="p-4">
                      <div className="h-4 rounded bg-muted/50 animate-pulse" style={{ width: `${70 - c * 8}%` }} />
                    </td>
                  ))}
                </tr>
              ))
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-10 text-center text-sm text-muted-foreground">
                  <p className="mb-3">No published posts yet. Schedule and publish your first post.</p>
                  <a
                    href="/dashboard/calendar"
                    className="inline-flex items-center gap-1 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity"
                  >
                    Open calendar <ChevronRight className="h-4 w-4" />
                  </a>
                </td>
              </tr>
            ) : (
              items.map((p) => (
                <tr key={p.id} className="hover:bg-muted/50 transition-colors">
                  <td className="p-4">
                    <button
                      onClick={() => setSelected(p)}
                      className="group flex max-w-[240px] items-center gap-1 text-left text-sm text-foreground hover:text-primary transition-colors"
                      title="Open post details"
                    >
                      <span className="truncate">{p.body || "Untitled"}</span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
                    </button>
                  </td>
                  <td className="p-4"><Badge variant="outline" className="text-[10px]">{p.pillar || "—"}</Badge></td>
                  <td className="p-4"><span className="text-xs text-muted-foreground">{p.approach ? p.approach.replace(/_/g, " ") : "—"}</span></td>
                  <td className="p-4"><span className="text-sm text-muted-foreground">{new Date(p.publishedAt).toLocaleDateString()}</span></td>
                  <td className="p-4"><Badge variant={p.status === "published" ? "secondary" : "outline"} className="text-[10px]">{p.status}</Badge></td>
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      {/* Always available: reuse the copy for a new post. */}
                      <button
                        onClick={() => copyText(p.body)}
                        className="p-1.5 text-muted-foreground hover:text-primary"
                        title="Copy post text"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                      {p.linkedinUrl && (
                        <button onClick={() => copyUrl(p.linkedinUrl)} className="p-1.5 text-muted-foreground hover:text-primary" title="Copy URL">
                          <LinkIcon className="h-4 w-4" />
                        </button>
                      )}
                      {p.linkedinUrl && (
                        <a href={p.linkedinUrl} target="_blank" rel="noopener noreferrer" className="p-1.5 text-muted-foreground hover:text-primary" title="Open on LinkedIn">
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      )}
                      {!p.linkedinUrl && (
                        <span className="text-[10px] text-muted-foreground" title="Published manually — no LinkedIn URL was returned">
                          manual
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* ---- Post drill-down ---- */}
      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>Post details</DialogTitle>
                <DialogDescription>
                  Published {new Date(selected.publishedAt).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })} IST
                  {selected.pillar ? ` · ${selected.pillar}` : ""}
                  {selected.approach ? ` · ${selected.approach.replace(/_/g, " ")}` : ""}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {/* Full copy */}
                <div className="rounded-xl border border-input bg-muted/30 p-4">
                  <p className="whitespace-pre-wrap text-sm leading-relaxed">{selected.body || "Untitled post."}</p>
                  {selected.hashtags && (
                    <p className="mt-3 text-sm text-primary">{selected.hashtags}</p>
                  )}
                </div>

                {/* Performance */}
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold">Performance</h4>
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${
                        statsAvailable && a?.source === "linkedin"
                          ? "border-green-600/40 text-green-700 bg-green-50/60 dark:bg-green-500/10 dark:text-green-400"
                          : "text-muted-foreground"
                      }`}
                    >
                      {statsAvailable && a?.source === "linkedin"
                        ? "Live from LinkedIn"
                        : statsAvailable
                          ? "Manual entry"
                          : "Not yet available"}
                    </Badge>
                  </div>
                  {statsAvailable && a ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {[
                        ["Impressions", a.impressions],
                        ["Reactions", a.reactions],
                        ["Comments", a.comments],
                        ["Reposts", a.reposts],
                      ].map(([label, value]) => (
                        <div key={String(label)} className="rounded-lg border border-input p-3 min-w-0">
                          <div className="text-[11px] font-medium text-muted-foreground truncate">{label}</div>
                          <div className="mt-0.5 text-lg font-bold tabular-nums">
                            {Number(value).toLocaleString("en-IN")}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-input p-3 text-xs text-muted-foreground">
                      No LinkedIn stats for this post yet — they appear once your LinkedIn app is approved for analytics
                      permission and the next refresh runs.
                    </div>
                  )}
                  {statsAvailable && a?.fetchedAt && (
                    <p className="mt-2 text-[11px] text-muted-foreground">
                      Engagement {((a.engagementRate || 0) * 100).toFixed(2)}% · updated{" "}
                      {new Date(a.fetchedAt).toLocaleString()}
                    </p>
                  )}
                </div>

                {/* Actions */}
                <div className="flex flex-wrap gap-2 border-t border-input pt-4">
                  <button
                    onClick={() => copyText(selected.body)}
                    className="inline-flex items-center gap-2 rounded-xl border border-input bg-background px-3 py-2 text-sm hover:bg-accent transition-colors"
                  >
                    <Copy className="h-4 w-4" /> Copy text
                  </button>
                  {selected.linkedinUrl && (
                    <>
                      <button
                        onClick={() => copyUrl(selected.linkedinUrl)}
                        className="inline-flex items-center gap-2 rounded-xl border border-input bg-background px-3 py-2 text-sm hover:bg-accent transition-colors"
                      >
                        <LinkIcon className="h-4 w-4" /> Copy URL
                      </button>
                      <a
                        href={selected.linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity"
                      >
                        <ExternalLink className="h-4 w-4" /> Open on LinkedIn
                      </a>
                    </>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
