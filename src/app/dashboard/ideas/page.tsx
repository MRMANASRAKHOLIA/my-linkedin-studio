"use client";
import { demoFetch } from "@/lib/demo/api";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Plus, Play, Loader2, FileText, TrendingUp, Lightbulb } from "lucide-react";
import { toast } from "@/hooks/use-toast";

interface Idea {
  id: string;
  title: string | null;
  approach: string | null;
  pillar: string | null;
  hook: string | null;
  central_idea: string | null;
  status: "candidate" | "selected" | "rejected";
  profile_fit_score: number | null;
}

export default function IdeasPage() {
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<"all" | "candidate" | "selected" | "rejected">("all");
  // Set by a global-search hit (?q=) so the matched idea is visible.
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    if (q) setSearchQuery(q);
    fetchIdeas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fetchIdeas() {
    setLoading(true);
    try {
      const res = await demoFetch("/api/ideas?action=list", { cache: "no-store" });
      const data = await res.json();
      setIdeas(data.ideas || []);
    } catch {
      toast({ variant: "destructive", title: "Failed", description: "Could not load ideas." });
    } finally {
      setLoading(false);
    }
  }

  async function selectIdea(id: string) {
    const idea = ideas.find((i) => i.id === id);
    await demoFetch("/api/ideas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "selected" }),
    });

    // Actually create drafts from the idea instead of just relabelling it.
    if (idea) {
      setLoading(true);
      try {
        const topic = [idea.title, idea.hook].filter(Boolean).join(" — ");
        const res = await demoFetch("/api/drafts?action=generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic,
            category: idea.pillar || undefined,
            summary: idea.hook || undefined,
            suggested_angle: idea.central_idea || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Generation failed");
        toast({
          title: "Idea selected",
          description: `${data.drafts?.length || 3} drafts created from this idea — open the AI Writer to review.`,
        });
      } catch (e: any) {
        toast({
          variant: "destructive",
          title: "Idea selected",
          description: `Draft generation failed: ${e.message || "unknown error"}`,
        });
      } finally {
        setLoading(false);
      }
    }
    fetchIdeas();
  }

  async function resetIdea(id: string) {
    await demoFetch("/api/ideas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "candidate" }),
    });
    fetchIdeas();
  }

  async function rejectIdea(id: string) {
    // Nothing in the app ever wrote status:"rejected", which made the
    // Rejected tab permanently empty. This is the missing writer.
    const res = await demoFetch("/api/ideas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "rejected" }),
    });
    if (!res.ok) {
      toast({ variant: "destructive", title: "Failed", description: "Could not reject the idea." });
      return;
    }
    toast({ title: "Idea rejected", description: "Find it under the Rejected tab." });
    fetchIdeas();
  }

  const filtered = ideas.filter(
    (i) =>
      (filter === "all" || i.status === filter) &&
      (!searchQuery ||
        [i.title, i.hook, i.central_idea]
          .filter(Boolean)
          .some((f) => String(f).toLowerCase().includes(searchQuery.toLowerCase())))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Content Ideas</h1>
          <p className="text-muted-foreground">Computed live from your research topics — never seeded.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchIdeas}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-medium border border-input bg-background px-4 py-2 text-sm font-medium disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCwIcon />} Refresh
          </button>
          <Link href="/dashboard/writer">
            <Button>Write a draft</Button>
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {["all", "candidate", "selected", "rejected"].map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f as any)}
            className={`rounded-md px-3 py-1 text-xs font-medium border transition-colors ${
              filter === f ? "bg-primary text-primary-foreground border-primary" : "border-input text-muted-foreground hover:bg-accent"
            }`}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
        {searchQuery && (
          <span className="inline-flex items-center gap-2 rounded-md border border-input px-3 py-1 text-xs text-muted-foreground">
            Matching <span className="font-medium text-foreground">“{searchQuery}”</span>
            <button onClick={() => setSearchQuery("")} className="hover:text-foreground" aria-label="Clear search filter">
              ✕
            </button>
          </span>
        )}
      </div>

      <div className="grid gap-4">
        {loading && ideas.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Computing ideas from your live research topics…
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-sm text-muted-foreground">
            <p>
              {filter === "rejected"
                ? "No rejected ideas — reject one to park it here."
                : "No ideas yet. Research topics and convert them to ideas."}
            </p>
            {filter !== "rejected" && (
              <Link href="/dashboard/discover" className="mt-2 inline-block text-xs font-medium text-primary hover:underline">
                Run research first →
              </Link>
            )}
          </div>
        ) : (
          filtered.map((idea) => (
            <IdeaCard key={idea.id} idea={idea} onSelect={selectIdea} onReset={resetIdea} onReject={rejectIdea} />
          ))
        )}
      </div>
    </div>
  );
}

function RefreshCwIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
    </svg>
  );
}

interface IdeaCardProps {
  idea: Idea;
  onSelect: (id: string) => void;
  onReset: (id: string) => void;
  onReject: (id: string) => void;
}

function IdeaCard({ idea, onSelect, onReset, onReject }: IdeaCardProps) {
  const isCandidate = idea.status === "candidate";
  return (
    <Card className="hover:border-primary/50 transition-colors">
      <CardHeader className="flex flex-row items-center justify-between py-3">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-[10px] uppercase tracking-wider">
            {idea.pillar}
          </Badge>
          <Badge variant={idea.status === "selected" ? "secondary" : idea.status === "rejected" ? "destructive" : "outline"} className="text-[10px]">
            {idea.status}
          </Badge>
        </div>
        {idea.profile_fit_score != null && (
          <span className="text-xs font-mono font-semibold text-muted-foreground">Fit: {idea.profile_fit_score}</span>
        )}
      </CardHeader>
      <CardContent className="py-3">
        <h3 className="font-semibold text-foreground">{idea.title || "Untitled idea"}</h3>
        {idea.approach && (
          <p className="text-xs text-muted-foreground mt-1">{idea.approach.replace(/_/g, " ")} approach</p>
        )}
        {idea.hook && (
          <p className="text-sm text-muted-foreground mt-2 line-clamp-2">{idea.hook}</p>
        )}
      </CardContent>
      <CardFooter className="flex items-center justify-between py-3">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
          <span className="text-xs text-muted-foreground truncate">
            {idea.central_idea ? idea.central_idea : "No central idea yet"}
          </span>
        </div>
        {isCandidate ? (
          <div className="flex items-center gap-3 shrink-0">
            <button onClick={() => onSelect(idea.id)} className="text-xs font-medium text-primary hover:underline">
              Select → draft
            </button>
            <button onClick={() => onReject(idea.id)} className="text-xs font-medium text-muted-foreground hover:text-destructive hover:underline">
              Reject
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-muted-foreground">{idea.status === "selected" ? "Ready for draft" : "Not selected"}</span>
            <button onClick={() => onReset(idea.id)} className="text-xs font-medium text-muted-foreground hover:text-primary hover:underline">
              Undo
            </button>
          </div>
        )}
      </CardFooter>
    </Card>
  );
}
