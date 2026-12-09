"use client";
import { demoFetch } from "@/lib/demo/api";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Calendar,
  Plus,
  Clock,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Edit,
  Play,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";

interface ScheduledPost {
  id: string;
  draftId: string | null;
  publishAt: string;
  status: "scheduled" | "published" | "failed" | "cancelled";
  body: string | null;
  pillar: string | null;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Local-calendar date key (YYYY-MM-DD) — avoids UTC/IST off-by-one bugs. */
function localDateKey(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function CalendarPage() {
  const [posts, setPosts] = useState<ScheduledPost[]>([]);
  const [loading, setLoading] = useState(true);
  // Null until mounted: the page is statically prerendered, so rendering the
  // current date during SSR would mismatch the client (build-time vs now).
  const [viewDate, setViewDate] = useState<Date | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  useEffect(() => {
    setViewDate(new Date());
    loadPosts();
  }, []);
  async function loadPosts() {
    setLoading(true);
    try {
      const res = await demoFetch("/api/calendar?action=list", { cache: "no-store" });
      const data = await res.json();
      setPosts((data.posts || []).map((p: any) => ({
        id: p.id,
        draftId: p.post_draft_id,
        publishAt: p.publish_at,
        status: p.status,
        body: p.body || null,
        pillar: p.pillar || null,
      })));
    } catch {
      toast({ variant: "destructive", title: "Failed", description: "Could not load calendar." });
    } finally {
      setLoading(false);
    }
  }

  // First paint happens before mount (SSR/prerender) — show a skeleton with
  // no date-dependent text, then swap in the real calendar after mount.
  if (!viewDate) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Content Calendar</h1>
          <p className="text-muted-foreground">Plan and schedule your LinkedIn posts (IST).</p>
        </div>
        <div className="grid grid-cols-7 gap-1 border border-input rounded-xl bg-background p-1">
          {DAYS.map((day) => (
            <div key={day} className="text-center py-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">
              {day}
            </div>
          ))}
          {Array.from({ length: 31 }, (_, i) => (
            <div key={`skeleton-${i}`} className="h-16 rounded-medium bg-muted/40 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const postsByDate = new Map<string, ScheduledPost[]>();
  posts.forEach((p) => {
    const key = localDateKey(p.publishAt);
    const arr = postsByDate.get(key) || [];
    arr.push(p);
    postsByDate.set(key, arr);
  });

  const monthName = viewDate.toLocaleString("default", { month: "long" });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Content Calendar</h1>
          <p className="text-muted-foreground">Plan and schedule your LinkedIn posts (IST).</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setViewDate((d) => { if (!d) return d; const n = new Date(d); n.setMonth(n.getMonth() - 1); return n; })}
            className="rounded-medium p-2 text-muted-foreground hover:bg-accent"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold">{monthName} {year}</span>
          <button
            onClick={() => setViewDate((d) => { if (!d) return d; const n = new Date(d); n.setMonth(n.getMonth() + 1); return n; })}
            className="rounded-medium p-2 text-muted-foreground hover:bg-accent"
            aria-label="Next month"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <Button onClick={() => setViewDate(new Date)}>Today</Button>
        </div>
      </div>

      {/* Data-loading hint — the calendar itself renders immediately */}
      {loading && posts.length === 0 && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Loading scheduled posts…
        </div>
      )}

      <div className="grid grid-cols-7 gap-1 border border-input rounded-xl bg-background p-1">
        {DAYS.map((day) => (
          <div key={day} className="text-center py-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">
            {day}
          </div>
        ))}
        {Array.from({ length: firstDay }).map((_, i) => (
          <div key={`empty-${i}`} className="h-16" />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = i + 1;
          const dateKey = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const dayPosts = postsByDate.get(dateKey) || [];
          const isToday = day === new Date().getDate() && month === new Date().getMonth() && year === new Date().getFullYear();
          const isSelected = selectedDate && dateKey === localDateKey(selectedDate);
          return (
            <div
              key={day}
              onClick={() => setSelectedDate(new Date(year, month, day))}
              className={cn(
                "h-16 flex flex-col justify-center items-center gap-1 cursor-pointer rounded-medium text-sm transition-colors",
                isSelected ? "bg-primary text-primary-foreground" : isToday ? "border border-input" : "hover:bg-accent",
                dayPosts.length > 0 ? "font-semibold" : "text-muted-foreground"
              )}
            >
              <span>{day}</span>
              {dayPosts.slice(0, 3).map((p) => (
                <div key={p.id} className={`h-1.5 w-1.5 rounded-full ${p.status === "published" ? "bg-green-500" : p.status === "failed" ? "bg-destructive" : "bg-primary"}`} title={`${p.status} post`} />
              ))}
              {dayPosts.length > 3 && (
                <div className="h-1.5 w-1.5 rounded-full bg-muted" />
              )}
            </div>
          );
        })}
      </div>

      {selectedDate && (
        <DayPanel
          date={selectedDate}
          posts={posts.filter((p) => localDateKey(p.publishAt) === localDateKey(selectedDate))}
          onCreated={loadPosts}
          onDelete={async (id) => {
            // Persist the unschedule — previously this only filtered local
            // state, so the post reappeared on the next refresh while the
            // UI claimed it was removed.
            try {
              const res = await demoFetch(`/api/calendar?id=${encodeURIComponent(id)}`, {
                method: "DELETE",
              });
              if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(data.error || "Delete failed");
              }
              setPosts((prev) => prev.filter((p) => p.id !== id));
              toast({ title: "Removed", description: "Post unscheduled." });
            } catch (e: any) {
              toast({ variant: "destructive", title: "Could not unschedule", description: e.message });
            }
          }}
        />
      )}

      {!selectedDate && (
        <div className="text-center py-12 text-sm text-muted-foreground">
          <Calendar className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
          <p>Select a date to view and schedule posts.</p>
          <a
            href="/dashboard/writer"
            className="mt-2 inline-block text-xs font-medium text-primary hover:underline"
          >
            Or draft a post first →
          </a>
        </div>
      )}
    </div>
  );
}

function DayPanel({ date, posts, onCreated, onDelete }: { date: Date; posts: ScheduledPost[]; onCreated: () => void; onDelete: (id: string) => void }) {
  const [scheduling, setScheduling] = useState(false);
  const dateStr = date.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });

  async function handleSchedule() {
    const note = prompt("What's this post about? (short note):", "");
    if (note === null) return;
    const h = prompt("Hour (0-23, IST):", "09");
    if (h === null) return;
    const m = prompt("Minute (0-59):", "00");
    if (m === null) return;

    const d = new Date(date);
    d.setHours(parseInt(h, 10) || 0, parseInt(m, 10) || 0, 0, 0);

    setScheduling(true);
    try {
      const res = await demoFetch("/api/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: null,
          publishAt: d.toISOString(),
          body: note.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error("Request failed");
      toast({
        title: "Scheduled",
        description: `Post scheduled for ${dateStr} ${h.padStart(2, "0")}:${m.padStart(2, "0")} IST`,
      });
      onCreated();
    } catch {
      toast({ variant: "destructive", title: "Schedule failed", description: "Could not schedule the post." });
    } finally {
      setScheduling(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between py-3">
        <div>
          <CardTitle className="text-sm">{dateStr}</CardTitle>
          <CardDescription>{posts.length} post(s) scheduled</CardDescription>
        </div>
        <Button size="sm" onClick={handleSchedule} disabled={scheduling}>
          {scheduling ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Plus className="h-3 w-3 mr-1" />} Schedule post
        </Button>
      </CardHeader>
      <CardContent className="py-3">
        {posts.length === 0 ? (
          <div className="text-center py-4">
            <p className="text-sm text-muted-foreground">No posts scheduled for this date.</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Use <span className="font-medium text-foreground">Schedule post</span> above to plan one.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {posts.map((p) => (
              <div key={p.id} className="flex items-center justify-between p-2.5 rounded-medium border border-input bg-background">
                <div className="flex items-center gap-2 flex-1">
                  <Play className="h-4 w-4 text-muted-foreground" />
                  <div className="text-sm truncate max-w-[200px]">{p.body ? p.body.slice(0, 80) : "Untitled post"}</div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px]">{p.status}</Badge>
                  <button onClick={() => onDelete(p.id)} className="p-1 text-muted-foreground hover:text-destructive" aria-label="Delete">
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function cn(...classes: (string | boolean | undefined | null)[]) {
  return classes.filter(Boolean).join(" ");
}
