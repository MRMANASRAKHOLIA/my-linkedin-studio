"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  TrendingUp,
  FileText,
  Clock,
  Users,
  CheckCircle2,
  AlertCircle,
  Rocket,
  Flame,
} from "lucide-react";
import { motion } from "framer-motion";
import Link from "next/link";

type DraftRow = { status: string; created_at: string };
type ScheduledRow = { status: string; publish_at: string };
type TopicRow = {
  title?: string;
  composite_score: number | null;
  created_at: string;
  is_rejected: boolean;
};
type Pillar = { name: string; weight: number };
type StreakSlot = { label: string; done: boolean; future: boolean };
type StreakInfo = { weeks: number; slots: StreakSlot[] };

interface OverviewViewProps {
  draftList: DraftRow[];
  scheduledList: ScheduledRow[];
  topicList: TopicRow[];
  pillars: Pillar[];
  /** Total posts in the Published log; falls back to published drafts. */
  publishedCount?: number;
  /** Real Tue/Wed/Fri publishing streak (IST) from the published log. */
  streak?: StreakInfo;
}

const STAT_CARDS: Array<{
  title: string;
  label: string;
  icon: React.ElementType;
  tile: string;
}> = [
  {
    title: "Upcoming posts",
    label: "In your publishing queue",
    icon: Clock,
    tile: "bg-primary/10 text-primary",
  },
  {
    title: "Awaiting approval",
    label: "Needs your review",
    icon: AlertCircle,
    tile: "bg-yellow-500/10 text-yellow-500",
  },
  {
    title: "Trending topics",
    label: "Live from Google News",
    icon: TrendingUp,
    tile: "bg-emerald-500/10 text-emerald-500",
  },
  {
    title: "Published",
    label: "Posts you've published",
    icon: CheckCircle2,
    tile: "bg-blue-500/10 text-blue-500",
  },
];

/** Format an ISO timestamp as IST wall-clock time (app schedules in IST). */
function istString(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

export function OverviewView({ draftList, scheduledList, topicList, pillars, publishedCount, streak }: OverviewViewProps) {
  const upcoming = scheduledList.filter((s) => s.status === "scheduled").length;
  const awaiting = draftList.filter(
    (d) => d.status === "pending_approval" || d.status === "draft"
  ).length;

  // IST wall-clock week math — the server renders in UTC and the client in
  // local time, so computing with local getters would hydrate a different
  // "this week" count than the server sent. IST offset math makes both agree.
  const IST_MS = 5.5 * 60 * 60 * 1000;
  const nowIst = new Date(Date.now() + IST_MS);
  const dow = nowIst.getUTCDay(); // 0=Sun
  const weekStartIst =
    Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate() - dow) - IST_MS;
  const thisWeek = scheduledList.filter((s) => {
    const t = new Date(s.publish_at).getTime();
    return t >= weekStartIst && s.status === "scheduled";
  }).length;

  const statValues = [
    String(upcoming),
    String(awaiting),
    String(topicList.length),
    String(publishedCount ?? draftList.filter((d) => d.status === "published").length),
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <motion.h1
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-2xl font-bold tracking-tight text-foreground"
          >
            Overview
          </motion.h1>
          <p className="text-muted-foreground">Your content operating system at a glance.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/dashboard/discover" className="flex items-center gap-2 whitespace-nowrap rounded-xl border border-input bg-background px-4 py-2 text-sm font-medium transition-colors hover:bg-accent">
            <TrendingUp className="h-4 w-4" /> Research now
          </Link>
          <Link href="/dashboard/writer" className="inline-flex items-center justify-center whitespace-nowrap rounded-xl border border-input bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:opacity-90">
            Create draft
          </Link>
        </div>
      </div>

      {/* Real publishing streak — computed from the published log (IST) */}
      {streak && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-input bg-background px-4 py-3">
          <span className="flex items-center gap-2 text-sm">
            <Flame className={`h-4 w-4 ${streak.weeks > 0 ? "text-orange-500" : "text-muted-foreground"}`} />
            <strong className="font-semibold">
              {streak.weeks > 0 ? `${streak.weeks}-week streak` : "Start your streak"}
            </strong>
            <span className="text-muted-foreground">
              {streak.weeks > 0 ? "— keep Tue/Wed/Fri alive" : "— publish this week to begin"}
            </span>
          </span>
          <span className="hidden sm:block h-4 w-px bg-border" />
          <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            This week:
            {streak.slots.map((s) => (
              <span
                key={s.label}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${
                  s.done
                    ? "border-green-600/40 bg-green-50/60 text-green-700 dark:bg-green-500/10 dark:text-green-400"
                    : s.future
                      ? "border-border text-muted-foreground"
                      : "border-amber-500/40 bg-amber-50/50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"
                }`}
                title={s.done ? `${s.label} published` : s.future ? `${s.label} upcoming` : `${s.label} missed`}
              >
                {s.label} {s.done ? "✓" : s.future ? "·" : "✗"}
              </span>
            ))}
          </span>
          <Link
            href="/dashboard/queue"
            className="ml-auto text-xs font-medium text-primary hover:underline"
          >
            Open queue →
          </Link>
        </div>
      )}

      {/* Bento stat grid — 1-up on phones, 2-up on tablets, 4-up only when there's real room */}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        {STAT_CARDS.map((stat, i) => (
          <motion.div
            key={stat.title}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            className="min-w-0"
          >
            <StatCard stat={stat} value={statValues[i]} />
          </motion.div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7 xl:col-span-8">
          <UpcomingCard upcoming={upcoming} thisWeek={thisWeek} scheduledList={scheduledList} />
        </div>
        <div className="min-w-0 lg:col-span-5 xl:col-span-4">
          <TrendingCard topics={topicList} />
          <AwaitingCard awaiting={awaiting} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7 xl:col-span-8">
          <PillarDistributionCard pillars={pillars} />
        </div>
        <div className="min-w-0 lg:col-span-5 xl:col-span-4">
          <QuickActionsCard />
        </div>
      </div>
    </div>
  );
}

function StatCard({ stat, value }: { stat: (typeof STAT_CARDS)[number]; value: string }) {
  return (
    <Card className="relative h-full overflow-hidden group">
      <CardHeader className="flex flex-row items-center gap-3 py-4">
        <div className={`h-9 w-9 shrink-0 rounded-xl flex items-center justify-center ${stat.tile}`}>
          <stat.icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium leading-tight text-muted-foreground">{stat.title}</p>
          <p className="text-xl font-bold leading-tight text-foreground">{value}</p>
          <p className="truncate text-[11px] text-muted-foreground" title={stat.label}>
            {stat.label}
          </p>
        </div>
      </CardHeader>
    </Card>
  );
}

function UpcomingCard({ upcoming, thisWeek, scheduledList }: { upcoming: number; thisWeek: number; scheduledList: ScheduledRow[] }) {
  const upcomingSorted = scheduledList
    .filter((s) => s.status === "scheduled")
    .sort((a, b) => new Date(a.publish_at).getTime() - new Date(b.publish_at).getTime())
    .slice(0, 5);

  return (
    <Card className="h-full">
      <CardHeader className="flex flex-row items-center justify-between py-4">
        <div>
          <CardTitle className="text-lg">Upcoming scheduled posts</CardTitle>
          <CardDescription>{upcoming} scheduled • {thisWeek} this week</CardDescription>
        </div>
        <Badge variant="outline" className="text-[10px]">IST</Badge>
      </CardHeader>
      <CardContent className="space-y-0">
        {upcomingSorted.length > 0 ? (
          upcomingSorted.map((s, i) => (
            <div key={`${s.publish_at}-${i}`} className="flex items-center justify-between gap-3 px-4 py-3 border-b border-input last:border-0">
              <div className="text-sm truncate">{istString(s.publish_at)} IST</div>
              <Badge variant="outline" className="text-[10px] shrink-0">Scheduled</Badge>
            </div>
          ))
        ) : (
          <div className="text-center py-8 text-sm text-muted-foreground">
            <Rocket className="h-5 w-5 mx-auto mb-2 opacity-50" />
            <p>No scheduled posts. Create and schedule your first post.</p>
            <a href="/dashboard/calendar" className="mt-2 inline-block text-xs font-medium text-primary hover:underline">
              Open calendar →
            </a>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function TrendingCard({ topics }: { topics: TopicRow[] }) {
  return (
    <Card className="mb-6">
      <CardHeader className="flex flex-row items-center justify-between gap-2 py-4">
        <div className="min-w-0">
          <CardTitle className="truncate text-lg">Relevant trending topics</CardTitle>
          <CardDescription>Live headlines · scored for your pillars</CardDescription>
        </div>
        <Link href="/dashboard/discover" className="shrink-0 text-xs font-medium text-primary hover:underline">
          View all trends →
        </Link>
      </CardHeader>
      <CardContent className="space-y-0">
        {topics.length > 0 ? (
          topics.slice(0, 4).map((t, i) => (
            <div key={`${t.created_at}-${i}`} className="flex items-center justify-between gap-3 px-4 py-3 border-b border-input last:border-0 group">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate text-foreground" title={t.title || ""}>
                  {t.title || "Untitled"}
                </div>
                <div className="text-xs text-muted-foreground">Score: {t.composite_score ?? 0}</div>
              </div>
              <Badge variant={t.is_rejected ? "destructive" : "secondary"} className="text-[10px] shrink-0">
                {t.is_rejected ? "Rejected" : "Relevant"}
              </Badge>
            </div>
          ))
        ) : (
          <div className="text-center py-8 text-sm text-muted-foreground">
            <p>Run research to discover relevant trends.</p>
            <Link href="/dashboard/discover" className="mt-2 inline-block text-xs font-medium text-primary hover:underline">
              Run research →
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AwaitingCard({ awaiting }: { awaiting: number }) {
  const plural = awaiting === 1 ? "draft needs" : "drafts need";
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 py-4">
        <div className="min-w-0">
          <CardTitle className="truncate text-lg">Awaiting your approval</CardTitle>
          <CardDescription>
            {awaiting} {plural} review
          </CardDescription>
        </div>
        {awaiting > 0 && (
          <Link
            href="/dashboard/writer"
            className="shrink-0 text-xs font-medium text-primary hover:underline"
          >
            Review drafts →
          </Link>
        )}
      </CardHeader>
      <CardContent>
        {awaiting > 0 ? (
          <div className="flex items-center justify-center py-6">
            <span className="text-sm text-muted-foreground">
              Review and approve drafts in the AI Writer.
            </span>
          </div>
        ) : (
          <div className="text-center py-8 text-sm text-muted-foreground">
            <p>Nothing awaiting approval.</p>
            <Link href="/dashboard/writer" className="mt-2 inline-block text-xs font-medium text-primary hover:underline">
              Generate drafts →
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PillarDistributionCard({ pillars }: { pillars: Pillar[] }) {
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>Content pillar distribution</CardTitle>
        <CardDescription>Your configured pillar weights</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {pillars.length > 0 ? (
          pillars.map((p) => (
            <div key={p.name} className="flex items-center justify-between gap-4 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <div className="h-2 w-2 shrink-0 rounded-full bg-primary" />
                <span className="truncate text-sm" title={p.name}>
                  {p.name}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-sm font-medium">{p.weight}%</span>
              </div>
            </div>
          ))
        ) : (
          <div className="text-center py-6 text-sm text-muted-foreground">
            <p>No pillars configured. Set up Brand Settings.</p>
            <Link href="/dashboard/brand" className="mt-2 inline-block text-xs font-medium text-primary hover:underline">
              Open Brand Settings →
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function QuickActionsCard() {
  const actions = [
    { title: "Research new trends", desc: "Run the research engine to discover fresh topics.", href: "/dashboard/discover", icon: TrendingUp },
    { title: "Generate a draft", desc: "Turn a topic into 3 profile-aligned drafts.", href: "/dashboard/writer", icon: FileText },
    { title: "Review brand settings", desc: "Tune your pillars, tone and identity.", href: "/dashboard/brand", icon: Users },
    { title: "Connect LinkedIn", desc: "Enable official OAuth publishing.", href: "/dashboard/integrations", icon: Rocket },
  ];

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle>Quick actions</CardTitle>
        <CardDescription>Get started in one click.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {actions.map((a) => {
          const Icon = a.icon;
          return (
            <Link key={a.title} href={a.href} className="flex items-center gap-3 px-4 py-3 rounded-xl border border-input bg-background hover:bg-accent transition-colors group">
              <Icon className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-foreground">{a.title}</div>
                <div className="text-xs text-muted-foreground">{a.desc}</div>
              </div>
              <span className="text-xs font-medium text-primary opacity-0 group-hover:opacity-100 transition-opacity ml-2">→</span>
            </Link>
          );
        })}
      </CardContent>
    </Card>
  );
}
