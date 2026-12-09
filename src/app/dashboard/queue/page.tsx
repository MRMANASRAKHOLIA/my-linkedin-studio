"use client";
import { demoFetch } from "@/lib/demo/api";

import { useEffect, useState } from "react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Activity,
  Clock,
  Loader2,
  RefreshCw,
  Play,
  AlertTriangle,
  CheckCircle2,
  Link as LinkIcon,
  PlugZap,
  Send,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";

interface QueueItem {
  id: string;
  draftId: string | null;
  publishAt: string;
  status: "scheduled" | "publishing" | "published" | "failed" | "cancelled";
  body: string | null;
  provider: string;
  retryCount: number;
  lastError: string | null;
}

export default function QueuePage() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [linkedInConnected, setLinkedInConnected] = useState(false);
  // In-flight row action id — blocks double-clicks on any row button.
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    loadQueue();
  }, []);

  async function loadQueue() {
    setLoading(true);
    try {
      const [queueRes, statusRes] = await Promise.all([
        demoFetch("/api/queue?action=list", { cache: "no-store" }),
        demoFetch("/api/integrations/linkedin?action=status", { cache: "no-store" }).catch(() => null),
      ]);
      const data = await queueRes.json();
      setItems((data.items || []).map((i: any) => ({
        id: i.id,
        draftId: i.post_draft_id,
        publishAt: i.publish_at,
        status: i.status,
        body: i.body || null,
        provider: i.provider || "manual",
        retryCount: i.retry_count || 0,
        lastError: i.last_error || null,
      })));
      if (statusRes) {
        const st = await statusRes.json().catch(() => null);
        setLinkedInConnected(Boolean(st?.connected && !st?.tokenExpired));
      }
    } catch {
      toast({ variant: "destructive", title: "Failed", description: "Could not load queue." });
    } finally {
      setLoading(false);
    }
  }

  async function retryItem(id: string) {
    if (busyId) return;
    setBusyId(id);
    try {
      const res = await demoFetch("/api/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "retry", id }),
      });
      if (!res.ok) throw new Error("Retry failed");
      loadQueue();
      toast({ title: "Retried", description: "Publishing retried." });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Retry failed", description: e.message });
    } finally {
      setBusyId(null);
    }
  }

  async function cancelItem(id: string) {
    if (busyId) return;
    setBusyId(id);
    try {
      const res = await demoFetch("/api/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", id }),
      });
      if (!res.ok) throw new Error("Cancel failed");
      loadQueue();
      toast({ title: "Cancelled", description: "Post removed from the queue." });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Cancel failed", description: e.message });
    } finally {
      setBusyId(null);
    }
  }

  async function markPublished(id: string) {
    if (busyId) return;
    setBusyId(id);
    try {
      const res = await demoFetch("/api/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "markPublished", id }),
      });
      if (!res.ok) throw new Error("Update failed");
      loadQueue();
      toast({ title: "Marked published", description: "Added to your Published Posts log." });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Update failed", description: e.message });
    } finally {
      setBusyId(null);
    }
  }

  async function publishNow(id: string) {
    if (busyId) return;
    setBusyId(id);
    try {
      const res = await demoFetch("/api/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "publishNow", id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Publish failed");
      loadQueue();
      toast({
        title: "Published to LinkedIn",
        description: data.url ? "Live on your feed — view it from Published Posts." : "Your post is live.",
      });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Publish failed", description: e.message });
      loadQueue();
    } finally {
      setBusyId(null);
    }
  }

  const pendingCount = items.filter((i) => i.status === "scheduled").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Publishing Queue</h1>
          <p className="text-muted-foreground">Monitor scheduled, publishing, and failed posts.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={loadQueue}
            disabled={loading}
            aria-label="Refresh queue"
            className="inline-flex items-center gap-2 rounded-medium border border-input bg-background px-4 py-2 text-sm font-medium disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {!linkedInConnected && pendingCount > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2 text-sm">
            <PlugZap className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
            <div>
              <span className="font-medium">
                {pendingCount} scheduled post{pendingCount === 1 ? "" : "s"} waiting — LinkedIn isn&apos;t connected.
              </span>{" "}
              <span className="text-muted-foreground">
                Connect to publish automatically at their scheduled time, or confirm manually with “Mark published”.
              </span>
            </div>
          </div>
          <a
            href="/dashboard/integrations"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline shrink-0"
          >
            <LinkIcon className="h-3.5 w-3.5" /> Connect LinkedIn
          </a>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-12">
        <div className="md:col-span-3 lg:col-span-4">
          <StatCard title="Pending" value={pendingCount} icon={<Clock color="text-muted-foreground" />} />
        </div>
        <div className="md:col-span-3 lg:col-span-4">
          <StatCard title="Published" value={items.filter((i) => i.status === "published").length} icon={<CheckCircle2 color="text-green-500" />} />
        </div>
        <div className="md:col-span-3 lg:col-span-4">
          <StatCard title="Failed" value={items.filter((i) => i.status === "failed").length} icon={<AlertTriangle color="text-destructive" />} />
        </div>
      </div>

      <div className="rounded-xl border border-input bg-background">
        <div className="border-b border-input px-4 py-3">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <span>Queue</span>
            <span>Provider</span>
          </div>
        </div>
        <div className="divide-y divide-input">
          {loading && items.length === 0 ? (
            <div className="p-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading queue…
            </div>
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              <Activity className="h-6 w-6 mx-auto mb-2 text-muted-foreground" />
              <p>No items in the publishing queue.</p>
              <a
                href="/dashboard/calendar"
                className="mt-3 inline-flex items-center gap-1 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity"
              >
                Schedule a post →
              </a>
            </div>
          ) : (
            items.map((item) => (
              <div key={item.id} className="px-4 py-3 flex items-center justify-between group hover:bg-accent/50">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <Play className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm text-foreground truncate" title={item.body || ""}>{item.body || "Untitled post"}</div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(item.publishAt).toLocaleString("en-IN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })} IST
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant={item.status === "scheduled" ? "secondary" : item.status === "failed" ? "destructive" : item.status === "published" ? "outline" : "outline"} className="text-[10px]">
                    {item.status}
                  </Badge>
                  <span className="hidden sm:inline text-xs text-muted-foreground">{item.provider}</span>
                  {item.status === "failed" && (
                    <button
                      onClick={() => retryItem(item.id)}
                      disabled={busyId === item.id}
                      className="p-1.5 text-xs font-medium text-primary hover:bg-accent rounded disabled:opacity-60"
                    >
                      {busyId === item.id ? <Loader2 className="h-3 w-3 animate-spin" /> : "Retry"}
                    </button>
                  )}
                  {item.status === "scheduled" && linkedInConnected && (
                    <button
                      onClick={() => publishNow(item.id)}
                      disabled={busyId !== null}
                      className="inline-flex items-center gap-1 p-1.5 text-xs font-medium text-primary hover:bg-accent rounded disabled:opacity-60"
                      title="Publish to LinkedIn right now via the official API"
                    >
                      {busyId === item.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                      Publish now
                    </button>
                  )}
                  {item.status === "scheduled" && (
                    <>
                      <button
                        onClick={() => markPublished(item.id)}
                        disabled={busyId !== null}
                        className="p-1.5 text-xs font-medium text-primary hover:bg-accent rounded disabled:opacity-60"
                        title="Confirm you posted this on LinkedIn yourself"
                      >
                        {busyId === item.id ? <Loader2 className="h-3 w-3 animate-spin" /> : "Mark published"}
                      </button>
                      <button
                        onClick={() => cancelItem(item.id)}
                        disabled={busyId !== null}
                        className="p-1.5 text-xs font-medium text-destructive hover:bg-red-50 dark:hover:bg-red-500/10 rounded disabled:opacity-60"
                      >
                        Cancel
                      </button>
                    </>
                  )}
                  {item.lastError && (
                    <span className="text-[10px] text-destructive max-w-[140px] truncate" title={item.lastError}>
                      <AlertTriangle className="h-3 w-3 mr-1 inline" /> {item.lastError}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({ title, value, icon }: { title: string; value: number; icon: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between py-4">
        <div>
          <CardTitle className="text-sm font-normal">{title}</CardTitle>
          <CardDescription className="text-[1.25rem] font-bold">{value}</CardDescription>
        </div>
        <div className="h-8 w-8 rounded-medium bg-muted flex items-center justify-center">{icon}</div>
      </CardHeader>
    </Card>
  );
}
