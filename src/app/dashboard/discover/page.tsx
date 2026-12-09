"use client";
import { demoFetch } from "@/lib/demo/api";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Search, RefreshCw, Plus, Play, Eye, Loader2 } from "lucide-react";
import { toast } from "@/hooks/use-toast";

interface Topic {
  id: string;
  title: string;
  category: string | null;
  summary: string | null;
  why_trending: string | null;
  why_relevant: string | null;
  suggested_angle: string | null;
  evidence: any;
  trend_score: number | null;
  profile_relevance_score: number | null;
  freshness_score: number | null;
  composite_score: number | null;
  claim_type: string | null;
  is_rejected: boolean;
  rejection_reason: string | null;
}

export default function DiscoverPage() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [loading, setLoading] = useState(false); // live research run in flight
  const [booting, setBooting] = useState(true); // initial list paint
  const [query, setQuery] = useState("");
  const [live, setLive] = useState<boolean | null>(null);

  useEffect(() => {
    (async () => {
      // A global-search hit (?q=) lands here pre-filtered so the matched
      // topic is actually visible instead of buried in the full list.
      const params = new URLSearchParams(window.location.search);
      const preset = params.get("q");
      if (preset) setQuery(preset);
      // Paint stored topics instantly so the page is never blank while a
      // full live-research run (~30s against Google News RSS) completes.
      try {
        const listRes = await demoFetch("/api/research?action=list", { cache: "no-store" });
        const listData = await listRes.json();
        const stored = listData.topics || [];
        if (stored.length) {
          setTopics(stored);
          setLive(true);
        }
      } catch {
        /* no stored topics — the live run below populates them */
      }
      setBooting(false);
      fetchTopics();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fetchTopics() {
    setLoading(true);
    try {
      const res = await demoFetch("/api/research?action=run", { cache: "no-store" });
      const data = await res.json();
      setTopics(data.topics || []);
      setLive(typeof data.live === "boolean" ? data.live : (data.topics || []).length > 0);
    } catch (e) {
      toast({ variant: "destructive", title: "Research failed", description: "Unable to load topics." });
    } finally {
      setLoading(false);
    }
  }

  const filtered = topics.filter((t) =>
    t.title?.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Discover Trends</h1>
          <p className="text-muted-foreground">Live headlines ranked by recency, relevance, and evidence quality.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchTopics}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-medium border border-input bg-background px-4 py-2 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Run research
          </button>
          <Link href="/dashboard/writer">
            <Button>Open writer</Button>
          </Link>
        </div>
      </div>

      {live === false && (
        <Card className="border-yellow-500/50 bg-yellow-50/50 dark:bg-yellow-500/10">
          <CardHeader className="flex flex-row items-center gap-2 py-3">
            <Play className="h-4 w-4 text-yellow-500" />
            <CardTitle className="text-sm">Offline</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              Couldn&apos;t reach Google News right now. Research runs against free public feeds — no API key needed — so just retry when you&apos;re back online.
            </p>
          </CardContent>
        </Card>
      )}

      {live === true && !loading && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse" />
          Live from Google News RSS · refreshed just now · free, no API key
        </div>
      )}

      {loading && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Refreshing live trends from Google News…
        </div>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <input
          type="text"
          placeholder="Search topics..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-9 pl-9 pr-3 rounded-medium border border-input bg-background text-sm outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground w-full"
        />
      </div>

      <div className="grid gap-4">
        {filtered.length === 0 ? (
          <div className="text-center py-12 text-sm text-muted-foreground">
            {loading || booting ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Running live research against Google News — this takes ~30 seconds…
              </span>
            ) : topics.length > 0 ? (
              "No topics match your search."
            ) : (
              <span className="flex flex-col items-center gap-3">
                <span>No topics found. Run research to discover trends.</span>
                <button
                  onClick={fetchTopics}
                  disabled={loading}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-60"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  Run research
                </button>
              </span>
            )}
          </div>
        ) : (
          filtered.map((t) => (
            <TopicCard key={t.id} topic={t} />
          ))
        )}
      </div>
    </div>
  );
}

function TopicCard({ topic }: { topic: Topic }) {
  const router = useRouter();
  const goDraft = () => router.push(`/dashboard/writer?topic=${encodeURIComponent(topic.title)}`);
  const scoreColor = (score: number | null) => {
    if (!score) return "text-muted-foreground";
    if (score >= 70) return "text-green-600 dark:text-green-400";
    if (score >= 40) return "text-yellow-600 dark:text-yellow-400";
    return "text-destructive";
  };

  return (
    <Card
      onClick={goDraft}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          goDraft();
        }
      }}
      role="link"
      tabIndex={0}
      aria-label={`Draft a post about ${topic.title}`}
      className="hover:border-primary/50 transition-colors cursor-pointer group"
    >
      <CardHeader className="flex flex-row items-center justify-between py-3">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-[10px] uppercase tracking-wider">
            {topic.category}
          </Badge>
          <Badge variant={topic.is_rejected ? "destructive" : "secondary"} className="text-[10px]">
            {topic.claim_type === "verified_fact" ? "Verified" : topic.claim_type === "reported_claim" ? "Reported" : "Opinion"}
          </Badge>
        </div>
        <span className={cn("text-xs font-mono font-semibold", scoreColor(topic.composite_score))}>
          {topic.composite_score ?? 0}
        </span>
      </CardHeader>
      <CardContent className="py-3">
        <h3 className="font-semibold text-foreground leading-snug">{topic.title}</h3>
        <p className="text-sm text-muted-foreground mt-2 line-clamp-2">{topic.summary}</p>
        <p className="text-xs text-muted-foreground mt-3"><strong>Why relevant:</strong> {topic.why_relevant || "—"}</p>
      </CardContent>
      <CardFooter className="flex items-center justify-between gap-3 py-3">
        <div className="min-w-0 flex-1 text-xs text-muted-foreground truncate">
          {topic.freshness_score ?? 0} freshness • {topic.trend_score ?? 0} trend
          {topic.evidence?.publisher ? ` • ${topic.evidence.publisher}` : ""}
        </div>
        <Link
          href={`/dashboard/writer?topic=${encodeURIComponent(topic.title)}`}
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 text-xs font-medium text-primary hover:underline"
        >
          Draft from this →
        </Link>
      </CardFooter>
    </Card>
  );
}

function cn(...classes: (string | boolean | undefined | null)[]) {
  return classes.filter(Boolean).join(" ");
}
