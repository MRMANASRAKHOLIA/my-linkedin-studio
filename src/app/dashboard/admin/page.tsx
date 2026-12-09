"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

/**
 * Admin-only system health dashboard (server-enforced by /api/admin/health).
 *
 * Shows service status, alerts, cron execution history and recent failures.
 * Refreshes every 60 s while the tab is open — one small indexed query set
 * per refresh, only ever fetched by an admin.
 */

interface HealthPayload {
  ok: boolean;
  now: string;
  services: {
    database: { ok: boolean; latencyMs: number; error: string | null };
    linkedin: { configured: boolean; errors24h: number };
    gemini: { configured: boolean; errors24h: number };
    cron: {
      lastRunAt: string | null;
      lastRunEvent: string | null;
      lastSuccessAt: string | null;
      expectedEveryMinutes: number;
      missed: boolean;
      history: Array<{
        ts: string;
        event: string;
        status: number | null;
        ms: number | null;
        detail: string | null;
      }>;
    };
    queue: { byStatus: Record<string, number>; stuckPublishing: number };
  };
  events24h: {
    total: number;
    byLevel: Record<string, number>;
    byCategory: Record<string, number>;
  };
  recurringFailures: Array<{ event: string; count: number; window: string }>;
  recentEvents: Array<{
    ts: string;
    level: string;
    category: string;
    event: string;
    route: string | null;
    status: number | null;
    ms: number | null;
    detail: string | null;
  }>;
  alerts: Array<{ severity: "critical" | "warning"; message: string }>;
}

const fmt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "—";

const levelCls: Record<string, string> = {
  info: "text-muted-foreground",
  warn: "text-amber-600 dark:text-amber-400",
  error: "text-destructive",
};

export default function AdminHealthPage() {
  const [data, setData] = useState<HealthPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/health", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        setError("You do not have access to this page.");
        setData(null);
        return;
      }
      if (!res.ok) throw new Error(`Health check failed (${res.status})`);
      const json: HealthPayload = await res.json();
      setData(json);
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Could not load health data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-56 animate-pulse rounded bg-muted" />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-lg bg-muted" />
      </div>
    );
  }

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>System health</CardTitle>
          <CardDescription>{error}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (!data) return null;

  const s = data.services;
  const cards = [
    {
      title: "Database",
      value: s.database.ok ? "Healthy" : "Down",
      sub: `${s.database.latencyMs} ms ping${s.database.error ? ` · ${s.database.error}` : ""}`,
      bad: !s.database.ok,
    },
    {
      title: "Cron (publish)",
      value: s.cron.missed ? "Missed" : "On schedule",
      sub: `last run ${fmt(s.cron.lastRunAt)} · every ${s.cron.expectedEveryMinutes} min`,
      bad: s.cron.missed,
    },
    {
      title: "Queue",
      value: `${s.queue.stuckPublishing} stuck`,
      sub: Object.entries(s.queue.byStatus)
        .map(([k, v]) => `${k}: ${v}`)
        .join(" · ") || "empty",
      bad: s.queue.stuckPublishing > 0,
    },
    {
      title: "Errors (24h)",
      value: String(data.events24h.byLevel.error || 0),
      sub: `linkedin ${s.linkedin.errors24h} · gemini ${s.gemini.errors24h} · total events ${data.events24h.total}`,
      bad: (data.events24h.byLevel.error || 0) >= 10,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">System health</h1>
        <p className="text-sm text-muted-foreground">
          Production monitoring — refreshed automatically every minute.
        </p>
      </div>

      {data.alerts.length > 0 && (
        <div
          role="alert"
          className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-4"
        >
          <p className="text-sm font-semibold text-destructive">
            {data.alerts.length} active alert{data.alerts.length > 1 ? "s" : ""}
          </p>
          <ul className="space-y-1">
            {data.alerts.map((a, i) => (
              <li
                key={i}
                className={`text-sm ${a.severity === "critical" ? "text-destructive" : "text-amber-700 dark:text-amber-400"}`}
              >
                {a.severity === "critical" ? "● " : "▲ "}
                {a.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.alerts.length === 0 && (
        <p className="text-sm text-muted-foreground" role="status">
          ✓ No active alerts — all monitored services healthy.
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.title}>
            <CardHeader className="pb-2">
              <CardDescription>{c.title}</CardDescription>
              <CardTitle
                className={c.bad ? "text-destructive" : "text-foreground"}
              >
                {c.value}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              {c.sub}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Cron execution history</CardTitle>
            <CardDescription>
              Last {s.cron.history.length} runs of publish-due-posts
            </CardDescription>
          </CardHeader>
          <CardContent>
            {s.cron.history.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No cron executions recorded yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {s.cron.history.map((h, i) => (
                  <li
                    key={i}
                    className="flex items-center justify-between gap-2 text-sm"
                  >
                    <span className="font-mono text-xs">{fmt(h.ts)}</span>
                    <span
                      className={
                        h.event === "cron.publish.ok"
                          ? "text-muted-foreground"
                          : "text-destructive"
                      }
                    >
                      {h.event}
                      {h.ms != null ? ` · ${h.ms} ms` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent failures & events</CardTitle>
            <CardDescription>
              Last {data.recentEvents.length} recorded events (30-day retention)
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.recentEvents.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing recorded — no failures since the log started.
              </p>
            ) : (
              <ul className="space-y-2">
                {data.recentEvents.map((e, i) => (
                  <li key={i} className="text-sm">
                    <span className="font-mono text-xs text-muted-foreground">
                      {fmt(e.ts)}
                    </span>{" "}
                    <span className={`font-medium ${levelCls[e.level] || ""}`}>
                      [{e.category}] {e.event}
                    </span>
                    {e.status ? (
                      <span className="text-muted-foreground"> · {e.status}</span>
                    ) : null}
                    {e.detail ? (
                      <span className="block truncate text-xs text-muted-foreground">
                        {e.detail}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {data.recurringFailures.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Recurring failures</CardTitle>
            <CardDescription>Same event ≥3× in the last hour</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-sm">
              {data.recurringFailures.map((r) => (
                <li key={r.event} className="text-destructive">
                  {r.event} — {r.count}× ({r.window})
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
