"use client";
import { demoFetch } from "@/lib/demo/api";

import { useEffect, useRef, useState } from "react";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { TrendingUp, Activity, Users, BarChart3, RefreshCw, Loader2, Lock, ShieldAlert, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";

const COLORS = ["#4f46e5", "#06b6d4", "#84cc16", "#f59e0b", "#ef4444"];

export default function AnalyticsPage() {
  const [metrics, setMetrics] = useState<any>({});
  const [loading, setLoading] = useState(false);
  const [recommendations, setRecommendations] = useState<string[] | null>(null);
  const [recsLoading, setRecsLoading] = useState(false);
  // Overall LinkedIn account statistics (lifetime followers + all-time totals).
  const [account, setAccount] = useState<any>(null);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountRefreshing, setAccountRefreshing] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const accountPollScheduled = useRef(false);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    setRecommendations(null);
    try {
      const res = await demoFetch("/api/analytics?action=summary", { cache: "no-store" });
      const data = await res.json();
      // The live endpoint returns dataUnavailable at the top level while the
      // demo store nests it inside metrics — normalise so the banner,
      // deltas and recommendation context all see the same flag.
      const m: any = { ...(data.metrics || {}) };
      m.dataUnavailable = data.dataUnavailable ?? m.dataUnavailable;
      setMetrics(m);
      loadRecommendations(m);
    } catch {
      toast({ variant: "destructive", title: "Failed", description: "Could not load analytics." });
    } finally {
      setLoading(false);
    }
    loadAccount();
  }

  /**
   * Overall account statistics from the server: cached LinkedIn snapshot +
   * studio-side numbers. `refresh` forces a new LinkedIn fetch (the server
   * applies a 10-minute cooldown to protect the free-tier quota).
   */
  async function loadAccount(refresh = false) {
    if (refresh) setAccountRefreshing(true);
    else setAccountLoading(true);
    try {
      const res = await demoFetch(`/api/analytics?action=account${refresh ? "&refresh=1" : ""}`, {
        cache: "no-store",
      });
      const data = await res.json();
      setAccount(data);
      // Connected with permission but no snapshot yet: LinkedIn's fetch runs
      // in the background server-side — check once more shortly so the real
      // numbers appear live instead of leaving an empty card.
      if (
        !refresh &&
        !accountPollScheduled.current &&
        data?.connected &&
        !data.tokenExpired &&
        (data.statsEnabled || data.profileAnalyticsEnabled) &&
        !data.account
      ) {
        accountPollScheduled.current = true;
        window.setTimeout(() => loadAccount(), 5000);
      }
    } catch {
      /* the card renders its honest empty state; never block the page */
    } finally {
      setAccountLoading(false);
      setAccountRefreshing(false);
    }
  }

  /** One-click OAuth — same official flow the Integrations page uses. */
  async function connectLinkedIn() {
    setConnecting(true);
    try {
      const res = await demoFetch("/api/integrations/linkedin?action=connect", { cache: "no-store" });
      const data = await res.json();
      if (data.authUrl) {
        window.location.href = data.authUrl;
        return;
      }
      toast({
        variant: "destructive",
        title: "Connect failed",
        description: data.error || "LinkedIn credentials not configured.",
      });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Connect failed", description: e?.message });
    } finally {
      setConnecting(false);
    }
  }

  // Strategy-aware recommendations generated live from this account's real
  // publishing data — never hardcoded.
  async function loadRecommendations(m: any) {
    setRecsLoading(true);
    try {
      const rows = (m.byPillar || []).map((p: any) => ({
        topic: p.name,
        impressions: 0,
        engagement: p.value,
      }));
      const context = [
        `Posts published: ${m.postsPublished || 0}.`,
        `Posts by pillar: ${(m.byPillar || []).map((p: any) => `${p.name} (${p.value})`).join(", ") || "none yet"}.`,
        `LinkedIn engagement metrics: ${m.dataUnavailable ? "not yet available (integration not connected)" : "available"}.`,
        "Publishing days: Tue/Wed/Fri (IST) by default.",
      ].join(" ");
      const res = await demoFetch("/api/analytics?action=recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows, context }),
      });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.recommendations) || !data.recommendations.length) {
        throw new Error(data.error || "No recommendations returned");
      }
      setRecommendations(data.recommendations);
    } catch {
      // Honest, data-derived fallback — still based on the user's own numbers.
      setRecommendations(fallbackRecommendations(m));
    } finally {
      setRecsLoading(false);
    }
  }

  // ---- real chart data (LinkedIn daily series, falling back to studio log) ----
  const acct = account?.account || null;
  const fmtDay = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  };
  const realDaily: Array<{ date: string; value: number }> = Array.isArray(acct?.daily)
    ? acct.daily
    : [];
  const perfData = realDaily.length
    ? realDaily.map((d) => ({ date: fmtDay(d.date), impressions: d.value }))
    : metrics.timeSeries || [];
  const perfDescription = realDaily.length
    ? "Daily impressions across all posts · last 30 days · from LinkedIn"
    : account?.connected && account?.statsEnabled
      ? "No daily series yet — refresh after LinkedIn grants analytics permission"
      : "Last 30 days — connect LinkedIn for real data";
  const followersSeries: Array<{ date: string; value: number }> = Array.isArray(
    acct?.followersDaily
  )
    ? acct.followersDaily
    : [];
  const followerData = followersSeries.map((d) => ({ date: fmtDay(d.date), followers: d.value }));
  const followerBadge = followersSeries.length
    ? { label: "Live from LinkedIn", cls: "border-green-600/40 text-green-700 bg-green-50/60 dark:bg-green-500/10 dark:text-green-400" }
    : !account?.connected
      ? { label: "Not connected", cls: "text-muted-foreground" }
      : account?.profileAnalyticsEnabled
        ? { label: "No data yet", cls: "text-muted-foreground" }
        : { label: "Locked — permission pending", cls: "border-amber-500/50 text-amber-700 bg-amber-50/60 dark:bg-amber-500/10 dark:text-amber-300" };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Analytics</h1>
          <p className="text-muted-foreground">Track LinkedIn post performance and content impact.</p>
        </div>
        <button onClick={load} disabled={loading} aria-label="Refresh analytics" className="rounded-medium border border-input bg-background px-3 py-2 text-sm disabled:opacity-60">
          {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <RefreshCw className="h-4 w-4" />}
        </button>
      </div>

      {loading && Object.keys(metrics).length === 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4" aria-busy="true" aria-label="Loading analytics">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-input bg-background p-5 space-y-3">
              <div className="h-3.5 w-24 rounded bg-muted/50 animate-pulse" />
              <div className="h-7 w-20 rounded bg-muted/60 animate-pulse" />
              <div className="h-3 w-32 rounded bg-muted/40 animate-pulse" />
            </div>
          ))}
        </div>
      ) : (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <MetricCard title="Posts published" value={metrics.postsPublished || 0} icon={<BarChart3 className="h-5 w-5" />} delta="From your publishing log" />
        <MetricCard
          title="Impressions"
          value={metrics.impressions || 0}
          icon={<TrendingUp className="h-5 w-5" />}
          delta={metrics.dataUnavailable ? "LinkedIn not connected" : "Lifetime, from LinkedIn"}
        />
        <MetricCard
          title="Engagement rate"
          value={`${metrics.engagementRate || 0}%`}
          icon={<Activity className="h-5 w-5" />}
          delta={metrics.dataUnavailable ? "LinkedIn not connected" : "Lifetime, from LinkedIn"}
        />
        <MetricCard
          title="Followers"
          value={account?.account?.followers ?? "—"}
          icon={<Users className="h-5 w-5" />}
          delta={
            account?.account?.followers != null
              ? "Lifetime, from LinkedIn"
              : account?.connected
                ? account?.statsEnabled || account?.profileAnalyticsEnabled
                  ? "Fetching from LinkedIn…"
                  : "Permission pending — reconnect to enable"
                : "LinkedIn not connected"
          }
        />
      </div>
      )}

      <AccountOverviewCard
        account={account}
        loading={accountLoading}
        refreshing={accountRefreshing}
        onRefresh={() => loadAccount(true)}
        onConnect={connectLinkedIn}
        connecting={connecting}
      />

      <div className="grid gap-6 md:grid-cols-12">
        <div className="md:col-span-7 lg:col-span-8">
          <Card>
            <CardHeader>
              <CardTitle>Performance over time</CardTitle>
              <CardDescription>{perfDescription}</CardDescription>
            </CardHeader>
            <CardContent>
              {perfData.length === 0 ? (
                <div className="flex h-[300px] items-center justify-center px-6 text-center text-sm text-muted-foreground">
                  No performance history yet — publish posts and connect LinkedIn to build it.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={perfData}>
                    <defs>
                      <linearGradient id="colorPosts" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#8884d8" stopOpacity={0.8} />
                        <stop offset="95%" stopColor="#8884d8" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <Tooltip />
                    <XAxis dataKey="date" />
                    <YAxis />
                    <Line type="monotone" dataKey="impressions" stroke="#8884d8" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="md:col-span-5 lg:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle>Posts by pillar</CardTitle>
            </CardHeader>
            <CardContent>
              {(metrics.byPillar || []).reduce(
                (sum: number, x: any) => sum + (x.value || 0),
                0
              ) === 0 ? (
                <div className="flex h-[260px] items-center justify-center px-4 text-center text-sm text-muted-foreground">
                  No posts yet — your pillar mix shows up here once you publish.
                </div>
              ) : (
                <>
                  {/* Slice labels are intentionally omitted: angle-positioned
                      labels clipped at the container edges and overlapped each
                      other. The legend below carries names, counts and shares. */}
                  <ResponsiveContainer width="100%" height={200}>
                    <PieChart>
                      <Pie
                        data={metrics.byPillar}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={85}
                        dataKey="value"
                      >
                        {metrics.byPillar.map((_: any, index: number) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5">
                    {metrics.byPillar.map((p: any, index: number) => {
                      const total =
                        metrics.byPillar.reduce((sum: number, x: any) => sum + (x.value || 0), 0) || 1;
                      return (
                        <span
                          key={p.name}
                          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
                        >
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: COLORS[index % COLORS.length] }}
                            aria-hidden="true"
                          />
                          <span className="max-w-[150px] truncate">{p.name}</span>
                          <span className="font-medium text-foreground">{p.value}</span>
                          <span className="tabular-nums">
                            {Math.round(((p.value || 0) / total) * 100)}%
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Follower growth — real daily series from LinkedIn's member analytics */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div className="min-w-0">
            <CardTitle>Follower growth</CardTitle>
            <CardDescription>
              {followerData.length
                ? "Daily follower count · last 30 days · from LinkedIn"
                : "Lifetime daily follower trend unlocks with LinkedIn analytics permission"}
            </CardDescription>
          </div>
          <Badge variant="outline" className={`text-[10px] shrink-0 ${followerBadge.cls}`}>
            {followerBadge.label}
          </Badge>
        </CardHeader>
        <CardContent>
          {followerData.length === 0 ? (
            <div className="flex h-[220px] items-center justify-center px-6 text-center text-sm text-muted-foreground">
              {account?.connected
                ? account?.profileAnalyticsEnabled
                  ? "No follower history yet — it appears after LinkedIn returns your daily series."
                  : "Connect LinkedIn with profile-analytics permission to see your follower trend."
                : "Connect LinkedIn to see your follower growth over time."}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={followerData}>
                <Tooltip />
                <XAxis dataKey="date" />
                <YAxis />
                <Line type="monotone" dataKey="followers" stroke="#10b981" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      {/* Manual lifetime tracker — works without any LinkedIn permission */}
      <ProfileTracker />

      <div className="rounded-xl border border-input bg-background p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold">Weekly AI recommendations</h3>
          {recsLoading && (
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" /> Analysing your week…
            </span>
          )}
        </div>
        <div className="space-y-3 text-sm text-muted-foreground">
          {recsLoading && !recommendations && (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-4 rounded bg-muted/60 animate-pulse" style={{ width: `${90 - i * 12}%` }} />
              ))}
            </div>
          )}
          {recommendations?.map((r: string, i: number) => (
            <div key={i} className="flex gap-3">
              <Badge variant="outline" className="text-[10px]">#{i + 1}</Badge>
              <p>{r}</p>
            </div>
          ))}
          {!recsLoading && !recommendations?.length && (
            <div className="text-center py-4">
              <p className="text-sm text-muted-foreground">Publish some posts to generate recommendations.</p>
              <a href="/dashboard/writer" className="mt-2 inline-block text-xs font-medium text-primary hover:underline">
                Write a post →
              </a>
            </div>
          )}
        </div>
      </div>

      {metrics.dataUnavailable && (
        <Card className="border-yellow-500/50 bg-yellow-50/50 dark:bg-yellow-500/10 p-4">
          <p className="text-sm text-yellow-800 dark:text-yellow-200">
            <span className="font-semibold">Data unavailable:</span> LinkedIn API metrics are not accessible. Connect a LinkedIn integration with member-posting permissions to populate analytics.
          </p>
        </Card>
      )}
    </div>
  );
}

/**
 * Profile growth — manual lifetime tracker.
 *
 * LinkedIn gates r_member_postAnalytics / r_member_profileAnalytics behind
 * Community Management API approval, so automated account analytics can be
 * unavailable indefinitely. This card lets the member log the numbers their
 * own LinkedIn dashboard shows (lifetime followers, 30-day profile views,
 * 7-day search appearances) and charts the lifetime trend. One snapshot per
 * IST day; values always come from the member — never invented.
 */
function ProfileTracker() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [form, setForm] = useState({ followers: "", views: "", searches: "" });

  useEffect(() => {
    loadSnapshots();
  }, []);

  async function loadSnapshots() {
    try {
      const res = await demoFetch("/api/analytics?action=snapshots", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setRows(Array.isArray(data.snapshots) ? data.snapshots : []);
      }
    } catch {
      /* the card renders its honest empty state */
    } finally {
      setLoading(false);
    }
  }

  const sorted = [...rows].sort(
    (a, b) => new Date(a.captured_at).getTime() - new Date(b.captured_at).getTime()
  );
  const latest = sorted[sorted.length - 1];
  const previous = sorted[sorted.length - 2];

  function openForm() {
    // Prefill with the last snapshot so weekly re-entry is one tap.
    setForm({
      followers: latest ? String(latest.followers) : "",
      views: latest?.profile_views != null ? String(latest.profile_views) : "",
      searches: latest?.search_appearances != null ? String(latest.search_appearances) : "",
    });
    setOpen(true);
  }

  async function save() {
    const followers = Number(form.followers);
    if (form.followers.trim() === "" || !Number.isFinite(followers) || followers < 0) {
      toast({
        variant: "destructive",
        title: "Followers required",
        description: "Enter the follower count shown on your LinkedIn profile (0 is fine).",
      });
      return;
    }
    const views = form.views.trim() === "" ? null : Number(form.views);
    const searches = form.searches.trim() === "" ? null : Number(form.searches);
    if (
      (views !== null && (!Number.isFinite(views) || views < 0)) ||
      (searches !== null && (!Number.isFinite(searches) || searches < 0))
    ) {
      toast({
        variant: "destructive",
        title: "Check the numbers",
        description: "Views and search appearances must be non-negative numbers, or left empty.",
      });
      return;
    }
    setSaving(true);
    try {
      const res = await demoFetch("/api/analytics?action=snapshots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          followers: Math.round(followers),
          profileViews: views === null ? null : Math.round(views),
          searchAppearances: searches === null ? null : Math.round(searches),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save the snapshot.");
      toast({
        title: "Snapshot logged",
        description: "Your profile numbers are now part of the lifetime trend.",
      });
      setOpen(false);
      await loadSnapshots();
    } catch (e: any) {
      toast({ variant: "destructive", title: "Save failed", description: e?.message });
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this snapshot?")) return;
    setDeletingId(id);
    try {
      const res = await demoFetch(`/api/analytics?action=snapshots&id=${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Could not delete the snapshot.");
      setRows((r) => r.filter((x) => x.id !== id));
      toast({ title: "Snapshot deleted" });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Delete failed", description: e?.message });
    } finally {
      setDeletingId(null);
    }
  }

  const chartData = sorted.map((r) => ({
    date: istShort(r.captured_at),
    followers: r.followers,
  }));
  const lifetimeChange = sorted.length > 1 ? latest.followers - sorted[0].followers : null;
  const sincePrev = latest && previous ? latest.followers - previous.followers : null;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div className="min-w-0">
          <CardTitle>Profile growth</CardTitle>
          <CardDescription>
            {sorted.length
              ? `Lifetime trend · ${sorted.length} snapshot${sorted.length === 1 ? "" : "s"} · entered by you from LinkedIn's dashboard`
              : "Manual lifetime tracker — log the numbers LinkedIn shows you, no API permission needed"}
          </CardDescription>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant="outline" className="hidden text-[10px] sm:inline-flex">
            Manual log
          </Badge>
          <Button size="sm" onClick={openForm} className="whitespace-nowrap">
            <Plus className="mr-1.5 h-4 w-4" /> Log snapshot
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {open && (
          <div className="space-y-3 rounded-xl border border-input bg-muted/30 p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor="snap-followers" className="text-xs font-medium text-muted-foreground">
                  Followers (lifetime) *
                </label>
                <Input
                  id="snap-followers"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  placeholder="e.g. 1240"
                  value={form.followers}
                  onChange={(e) => setForm((f) => ({ ...f, followers: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="snap-views" className="text-xs font-medium text-muted-foreground">
                  Profile views (last 30 days)
                </label>
                <Input
                  id="snap-views"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  placeholder="optional"
                  value={form.views}
                  onChange={(e) => setForm((f) => ({ ...f, views: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="snap-searches" className="text-xs font-medium text-muted-foreground">
                  Search appearances (last 7 days)
                </label>
                <Input
                  id="snap-searches"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  placeholder="optional"
                  value={form.searches}
                  onChange={(e) => setForm((f) => ({ ...f, searches: e.target.value }))}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Open your LinkedIn profile and click <span className="font-medium text-foreground">Analytics</span> under the
              headline. Followers is a lifetime total; views and search appearances are the rolling windows LinkedIn
              shows. One snapshot per day keeps the trend honest.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button size="sm" onClick={save} disabled={saving}>
                {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Plus className="mr-1.5 h-4 w-4" />}
                Save snapshot
              </Button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading snapshots">
            <div className="h-4 w-40 rounded bg-muted/60 animate-pulse" />
            <div className="h-[200px] rounded bg-muted/40 animate-pulse" />
          </div>
        ) : sorted.length === 0 ? (
          <div className="flex h-[200px] flex-col items-center justify-center gap-3 px-6 text-center">
            <p className="max-w-lg text-sm text-muted-foreground">
              Log your first snapshot: open your LinkedIn profile →{" "}
              <span className="font-medium text-foreground">Analytics</span>, note your followers, profile views and
              search appearances, then enter them here. The studio charts the lifetime trend from there — no API
              permission required.
            </p>
            <Button size="sm" variant="outline" onClick={openForm}>
              <Plus className="mr-1.5 h-4 w-4" /> Log first snapshot
            </Button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-input p-3">
                <div className="text-[11px] text-muted-foreground">Followers now</div>
                <div className="mt-0.5 text-xl font-bold text-foreground tabular-nums">
                  {latest.followers.toLocaleString("en-IN")}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {sincePrev === null
                    ? "first snapshot"
                    : `${sincePrev >= 0 ? "+" : ""}${sincePrev.toLocaleString("en-IN")} since last`}
                </div>
              </div>
              <div className="rounded-xl border border-input p-3">
                <div className="text-[11px] text-muted-foreground">Lifetime change</div>
                <div className="mt-0.5 text-xl font-bold text-foreground tabular-nums">
                  {lifetimeChange === null
                    ? "—"
                    : `${lifetimeChange >= 0 ? "+" : ""}${lifetimeChange.toLocaleString("en-IN")}`}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {sorted.length > 1 ? `since ${istShort(sorted[0].captured_at)}` : "needs 2 snapshots"}
                </div>
              </div>
              <div className="rounded-xl border border-input p-3">
                <div className="text-[11px] text-muted-foreground">Snapshots</div>
                <div className="mt-0.5 text-xl font-bold text-foreground tabular-nums">{sorted.length}</div>
                <div className="text-[11px] text-muted-foreground">one per day max</div>
              </div>
              <div className="rounded-xl border border-input p-3">
                <div className="text-[11px] text-muted-foreground">Last logged</div>
                <div className="mt-0.5 text-xl font-bold text-foreground">
                  {relTime(latest.captured_at) || "—"}
                </div>
                <div className="text-[11px] text-muted-foreground">{istDayLabel(latest.captured_at)}</div>
              </div>
            </div>

            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={chartData}>
                <Tooltip />
                <XAxis dataKey="date" />
                <YAxis />
                <Line
                  type="monotone"
                  dataKey="followers"
                  stroke="#4f46e5"
                  strokeWidth={2}
                  dot={{ r: 3, strokeWidth: 0 }}
                />
              </LineChart>
            </ResponsiveContainer>

            <div className="space-y-1">
              <div className="text-xs font-medium text-muted-foreground">Recent snapshots</div>
              {[...sorted].reverse().slice(0, 5).map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-input px-3 py-2 text-sm"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
                    <span className="font-medium text-foreground">{istDayLabel(r.captured_at)}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {r.followers.toLocaleString("en-IN")} followers
                    </span>
                    {r.profile_views != null && (
                      <span className="tabular-nums text-muted-foreground">{r.profile_views} views (30d)</span>
                    )}
                    {r.search_appearances != null && (
                      <span className="tabular-nums text-muted-foreground">{r.search_appearances} searches (7d)</span>
                    )}
                  </div>
                  <button
                    onClick={() => remove(r.id)}
                    disabled={deletingId === r.id}
                    aria-label={`Delete snapshot from ${istDayLabel(r.captured_at)}`}
                    className="shrink-0 rounded p-1.5 text-muted-foreground hover:bg-accent hover:text-destructive transition-colors disabled:opacity-50"
                  >
                    {deletingId === r.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** IST wall-clock labels — the studio schedules and reports everything in IST. */
function istDayLabel(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function istShort(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
  });
}

function MetricCard({ title, value, icon, delta }: { title: string; value: number | string; icon: React.ReactNode; delta: string }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between py-4">
        <div>
          <CardTitle className="text-sm font-normal">{title}</CardTitle>
          <CardDescription className="text-2xl font-bold">{value}</CardDescription>
        </div>
        <div className="h-9 w-9 rounded-medium bg-muted flex items-center justify-center text-muted-foreground">{icon}</div>
      </CardHeader>
      <CardFooter>
        <p className="text-xs text-muted-foreground">{delta}</p>
      </CardFooter>
    </Card>
  );
}

/** Lifetime account tiles — LinkedIn's `q=me` analytics + studio totals. */
const ACCOUNT_TILES = [
  { key: "followers", label: "Followers", source: "linkedin" },
  { key: "impressions", label: "Impressions", source: "linkedin" },
  { key: "reactions", label: "Reactions", source: "linkedin" },
  { key: "comments", label: "Comments", source: "linkedin" },
  { key: "reposts", label: "Reposts", source: "linkedin" },
  { key: "reached", label: "Members reached", source: "linkedin" },
  { key: "linkClicks", label: "Link clicks", source: "linkedin" },
  { key: "saves", label: "Saves", source: "linkedin" },
  { key: "sends", label: "Sends", source: "linkedin" },
  { key: "followersGained", label: "Followers gained", source: "linkedin" },
  { key: "profileViewsFromContent", label: "Profile views†", source: "linkedin" },
  { key: "studioPosts", label: "Posts from Studio", source: "studio" },
] as const;

function relTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hr ago`;
  const day = Math.floor(hr / 24);
  return `${day} day${day === 1 ? "" : "s"} ago`;
}

/**
 * Overall LinkedIn account statistics: lifetime followers + all-time totals
 * across every post on the profile, each tile labelled with its source.
 * Missing LinkedIn permissions lock the affected tiles honestly (—) with a
 * one-click Reconnect — numbers are never invented.
 */
function AccountOverviewCard({
  account,
  loading,
  refreshing,
  onRefresh,
  onConnect,
  connecting,
}: {
  account: any;
  loading: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onConnect: () => void;
  connecting: boolean;
}) {
  const snapshot = account?.account || null;
  const studio = account?.studio || null;
  const anyScope = Boolean(account?.statsEnabled || account?.profileAnalyticsEnabled);
  const live =
    Boolean(snapshot) &&
    (snapshot.followers != null || Object.keys(snapshot.totals || {}).length > 0);
  const fetchedRel = relTime(account?.accountFetchedAt);

  const badge = !account?.connected
    ? { label: "Not connected", cls: "text-muted-foreground" }
    : !anyScope || (snapshot && !live)
      ? { label: "Locked — permission pending", cls: "border-amber-500/50 text-amber-700 bg-amber-50/60 dark:bg-amber-500/10 dark:text-amber-300" }
      : live
        ? { label: "Live from LinkedIn", cls: "border-green-600/40 text-green-700 bg-green-50/60 dark:bg-green-500/10 dark:text-green-400" }
        : { label: "Fetching from LinkedIn…", cls: "text-muted-foreground" };

  const tileValue = (key: string, source: string): number | null => {
    if (source === "studio") return key === "studioPosts" ? (studio?.postsPublished ?? null) : null;
    if (!snapshot) return null;
    if (key === "followers") return snapshot.followers ?? null;
    return snapshot.totals?.[key] ?? null;
  };

  const tileLocked = (key: string, source: string): boolean => {
    if (source === "studio" || !snapshot) return false;
    return tileValue(key, source) == null;
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2 text-base">
            <BarChart3 className="h-4 w-4" /> LinkedIn account overview
          </CardTitle>
          <CardDescription>
            Lifetime followers and all-time totals across every post on your profile — straight from LinkedIn&apos;s
            analytics API.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Badge variant="outline" className={`text-[10px] ${badge.cls}`}>
            {badge.label}
          </Badge>
          {account?.connected && (
            <button
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="Refresh LinkedIn account statistics"
              className="rounded-medium border border-input bg-background px-3 py-2 disabled:opacity-60"
            >
              {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            </button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading && !account ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-lg border border-input p-3">
                <div className="h-3 w-20 rounded bg-muted/60 animate-pulse" />
                <div className="mt-2 h-6 w-14 rounded bg-muted/60 animate-pulse" />
              </div>
            ))}
          </div>
        ) : !account?.connected ? (
          <div className="rounded-xl border border-input p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Lock className="h-4 w-4 text-muted-foreground" />
              {account?.demoMode ? "Demo mode — LinkedIn not connected" : "LinkedIn not connected"}
            </div>
            <p className="text-sm text-muted-foreground">
              {account?.demoMode
                ? "Overall account statistics need server-side LinkedIn credentials (LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET on Vercel). Everything else on this page keeps working from your local publishing log."
                : "Connect LinkedIn to see lifetime followers and all-time totals for your whole profile here. Until then this card stays honest — no invented numbers."}
            </p>
            {!account?.demoMode && (
              <Button onClick={onConnect} disabled={connecting} className="w-auto flex items-center gap-2">
                {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />}
                Connect LinkedIn
              </Button>
            )}
          </div>
        ) : !anyScope ? (
          /* Connected, but LinkedIn has not granted the analytics products. */
          <div className="rounded-xl border border-amber-500/50 bg-amber-50/60 dark:bg-amber-500/10 p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-amber-800 dark:text-amber-200">
              <ShieldAlert className="h-4 w-4" /> Locked — LinkedIn hasn&apos;t granted analytics permission yet
            </div>
            <p className="text-sm text-amber-800/90 dark:text-amber-200/90">
              Your connection works and publishing is live, but LinkedIn restricts follower and post-analytics reads to
              approved apps. Reconnect to re-check — the numbers switch on automatically the moment your LinkedIn app is
              approved for <code className="font-mono text-xs">r_member_postAnalytics</code> and{" "}
              <code className="font-mono text-xs">r_member_profileAnalytics</code>.
            </p>
            <div className="flex flex-wrap gap-3 items-center">
              <Button onClick={onConnect} disabled={connecting} className="w-auto flex items-center gap-2">
                {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                Reconnect to re-check
              </Button>
              <a
                href="https://learn.microsoft.com/en-us/linkedin/marketing/community-management-app-review"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-sm text-amber-800 dark:text-amber-200 underline underline-offset-2"
              >
                How approval works
              </a>
            </div>
          </div>
        ) : (
          <>
            {!snapshot && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" /> Fetching lifetime statistics from LinkedIn — this can take a
                few seconds.
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
              {ACCOUNT_TILES.map((t) => {
                const value = tileValue(t.key, t.source);
                const locked = tileLocked(t.key, t.source);
                const fetching = t.source === "linkedin" && !snapshot;
                return (
                  <div key={t.key} className="rounded-lg border border-input p-3 min-w-0">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] font-medium text-muted-foreground truncate">{t.label}</span>
                      {t.source === "studio" ? (
                        <Badge variant="outline" className="shrink-0 text-[9px] px-1 py-0">
                          Studio
                        </Badge>
                      ) : fetching ? null : locked ? (
                        <Lock className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" aria-label="Permission pending" />
                      ) : (
                        <Badge
                          variant="outline"
                          className="shrink-0 text-[9px] px-1 py-0 text-green-700 dark:text-green-400 border-green-600/40"
                        >
                          Live
                        </Badge>
                      )}
                    </div>
                    <div className="mt-1 text-xl font-bold tabular-nums truncate">
                      {fetching ? "…" : value == null ? "—" : value.toLocaleString("en-IN")}
                    </div>
                    {locked && !fetching && (
                      <div className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-300 truncate">Permission pending</div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-input pt-3 text-[11px] text-muted-foreground">
              <span>
                {fetchedRel ? `LinkedIn snapshot · updated ${fetchedRel}` : "No LinkedIn snapshot yet"}
                {account?.accountStale ? " · refreshing…" : ""} · Studio numbers from your own publishing log
              </span>
              <span>
                † Profile views = views coming from your content. LinkedIn notes reaction/comment/repost counts may not
                match LinkedIn&apos;s own UI.
              </span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Honest fallback when the AI endpoint is unreachable: derives guidance from
 * the same real numbers shown on this page — never generic filler.
 */
function fallbackRecommendations(m: any): string[] {
  const lines: string[] = [];
  const published = m.postsPublished || 0;
  const active = (m.byPillar || [])
    .filter((p: any) => p.value > 0)
    .sort((a: any, b: any) => b.value - a.value);

  if (published === 0) {
    lines.push("You haven't published from this app yet — schedule your first Tue/Wed/Fri post to start generating real performance data.");
  } else {
    lines.push(`You've published ${published} post(s) from this app — keep the Tue/Wed/Fri IST cadence for 2-3 weeks before changing anything.`);
  }
  if (active.length) {
    lines.push(`Your strongest pillar so far is ${active[0].name} (${active[0].value} post${active[0].value > 1 ? "s" : ""}) — keep it in the rotation while you build the others.`);
  } else {
    lines.push("No pillar data yet — ideas and drafts are tagged by pillar, so generate from Discover to start the mix.");
  }
  if (m.dataUnavailable) {
    lines.push("LinkedIn metrics aren't connected yet, so judge hooks by the replies you actually get — question-led hooks tend to earn more.");
  }
  lines.push("Next experiment: alternate question-led and contrarian hooks on the same pillar for two weeks, then compare reply quality.");
  return lines;
}
