"use client";
import { demoFetch } from "@/lib/demo/api";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Clock,
  Bell,
  ShieldAlert,
  RefreshCw,
  Loader2,
  Activity,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";

export default function SettingsPage() {
  const [prefs, setPrefs] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await demoFetch("/api/settings?action=get", { cache: "no-store" });
      const data = await res.json();
      setPrefs(data.prefs || {
        publishing_frequency_per_week: 3,
        publishing_days: [2, 3, 5],
        publishing_time: "09:00",
        timezone: "Asia/Kolkata",
        auto_mode: false,
        max_posts_per_week: 3,
        fact_check_required: true,
        emergency_pause: false,
        notify_on_publish: true,
        topic_exclusions: [],
        restricted_subjects: [],
      });
    } catch {
      toast({ variant: "destructive", title: "Failed", description: "Could not load settings." });
      // Fall back to defaults so the form is usable instead of an endless
      // skeleton when the settings request fails.
      setPrefs({
        publishing_frequency_per_week: 3,
        publishing_days: [2, 3, 5],
        publishing_time: "09:00",
        timezone: "Asia/Kolkata",
        auto_mode: false,
        max_posts_per_week: 3,
        fact_check_required: true,
        emergency_pause: false,
        notify_on_publish: true,
        topic_exclusions: [],
        restricted_subjects: [],
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function save() {
    setLoading(true);
    try {
      const res = await demoFetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(prefs),
      });
      if (!res.ok) throw new Error("Save failed");
      toast({ title: "Saved", description: "Preferences updated." });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Save failed", description: e.message });
    } finally {
      setLoading(false);
    }
  }

  // First load: prefs is null until the fetch resolves (never blank).
  if (!prefs) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
          <p className="text-muted-foreground">Configure publishing frequency, automation, and safety rules.</p>
        </div>
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-input bg-background p-6 space-y-4">
            <div className="h-5 w-44 rounded bg-muted/60 animate-pulse" />
            <div className="h-3 w-64 rounded bg-muted/50 animate-pulse" />
            <div className="space-y-3 pt-2">
              {Array.from({ length: 2 }).map((__, j) => (
                <div key={j} className="h-9 w-full rounded-xl bg-muted/40 animate-pulse" />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground">Configure publishing frequency, automation, and safety rules.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Publishing schedule</CardTitle>
          <CardDescription>Default: 3 posts per week at 09:00 IST.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="set-posts-per-week">Posts per week</Label>
            <Input
              id="set-posts-per-week"
              type="number"
              min="1" max="14"
              value={prefs.publishing_frequency_per_week}
              onChange={(e) => setPrefs({ ...prefs, publishing_frequency_per_week: Math.max(1, Math.min(14, Number(e.target.value) || 1)) })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="set-publish-time">Publishing time (IST)</Label>
            <Input
              id="set-publish-time"
              type="time"
              value={prefs.publishing_time}
              onChange={(e) => setPrefs({ ...prefs, publishing_time: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="set-publish-days">Publishing days</Label>
            <p className="text-xs text-muted-foreground">1=Mon … 7=Sun. Default: Tue/Wed/Fri.</p>
            <Input
              id="set-publish-days"
              value={prefs.publishing_days?.join(", ") ?? "2,3,5"}
              onChange={(e) => setPrefs({ ...prefs, publishing_days: e.target.value.split(",").map((s) => Number(s.trim())).filter((n) => n >= 1 && n <= 7) })}
            />
          </div>
        </CardContent>
        <CardFooter>
          <Button onClick={save} disabled={loading}>Save schedule</Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Automation mode</CardTitle>
          <CardDescription>Assisted (default) requires your approval before publishing.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium">Automatic mode</p>
              <p className="text-xs text-muted-foreground">AI drafts and schedules within rules (pre-approved topics only).</p>
            </div>
            <Switch
              aria-label="Automatic mode"
              checked={prefs.auto_mode === true}
              onCheckedChange={(v) => setPrefs({ ...prefs, auto_mode: v })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="set-max-posts">Max posts per week (auto mode)</Label>
            <Input
              id="set-max-posts"
              type="number"
              min="1" max="7"
              value={prefs.max_posts_per_week}
              onChange={(e) => setPrefs({ ...prefs, max_posts_per_week: Math.max(1, Math.min(7, Number(e.target.value) || 1)) })}
            />
          </div>
          <div className="space-y-2">
            <Label>Fact-check required</Label>
            <p className="text-xs text-muted-foreground">Unverified claims are flagged before approval.</p>
            <Switch
              aria-label="Fact-check required"
              checked={prefs.fact_check_required !== false}
              onCheckedChange={(v) => setPrefs({ ...prefs, fact_check_required: v })}
            />
          </div>
          <div className="space-y-2">
            <Label>Notify on publish</Label>
            <Switch
              aria-label="Notify on publish"
              checked={prefs.notify_on_publish !== false}
              onCheckedChange={(v) => setPrefs({ ...prefs, notify_on_publish: v })}
            />
          </div>
        </CardContent>
        <CardFooter>
          <Button onClick={save} disabled={loading}>Save automation</Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Safety &amp; controls</CardTitle>
          <CardDescription>Guardrails for automatic publishing.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium">Emergency pause</p>
              <p className="text-xs text-muted-foreground">Stops all scheduled publishing immediately.</p>
            </div>
            <Switch
              aria-label="Emergency pause"
              checked={prefs.emergency_pause === true}
              onCheckedChange={(v) => setPrefs({ ...prefs, emergency_pause: v })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="set-topic-exclusions">Topic exclusions (comma-separated)</Label>
            <Input
              id="set-topic-exclusions"
              value={prefs.topic_exclusions?.join(", ") ?? ""}
              onChange={(e) => setPrefs({ ...prefs, topic_exclusions: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
            />
            <p className="text-xs text-muted-foreground">Topics here are never auto-selected.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="set-restricted">Restricted subjects (comma-separated)</Label>
            <Input
              id="set-restricted"
              value={prefs.restricted_subjects?.join(", ") ?? "political advice, financial advice, medical claims"}
              onChange={(e) => setPrefs({ ...prefs, restricted_subjects: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
            />
            <p className="text-xs text-muted-foreground">Never auto-published without explicit approval.</p>
          </div>
        </CardContent>
        <CardFooter>
          <Button onClick={save} disabled={loading}>Save safety</Button>
        </CardFooter>
      </Card>

      <div className="rounded-xl border border-input bg-muted/50 p-6">
        <div className="flex items-center gap-3">
          <ShieldAlert className="h-5 w-5 text-muted-foreground" />
          <div>
            <p className="font-medium">Important</p>
            <p className="text-sm text-muted-foreground">
              Even in automatic mode, sensitive, political, financial-advice or unverified claims require explicit approval. You remain in control of your professional identity.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
