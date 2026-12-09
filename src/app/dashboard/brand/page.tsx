"use client";
import { demoFetch } from "@/lib/demo/api";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Save, RefreshCw } from "lucide-react";
import { toast } from "@/hooks/use-toast";

export default function BrandPage() {
  const [profile, setProfile] = useState<any>(null);
  const [pillars, setPillars] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [booting, setBooting] = useState(true);
  const [newPillarName, setNewPillarName] = useState("");

  async function load() {
    setLoading(true);
    try {
      const [pRes, bRes] = await Promise.all([
        demoFetch("/api/brand?action=pillars", { cache: "no-store" }),
        demoFetch("/api/brand?action=profile", { cache: "no-store" }),
      ]);
      const pData = await pRes.json();
      const bData = await bRes.json();
      setPillars(pData.pillars || []);
      setProfile(bData.profile || null);
    } catch {
      toast({ variant: "destructive", title: "Failed", description: "Could not load brand settings." });
    } finally {
      setLoading(false);
      setBooting(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function saveProfile() {
    setLoading(true);
    try {
      const res = await demoFetch("/api/brand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "saveProfile", profile }),
      });
      if (!res.ok) throw new Error("Save failed");
      toast({ title: "Saved", description: "Brand profile updated." });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Save failed", description: e.message });
    } finally {
      setLoading(false);
    }
  }

  async function savePillars() {
    const total = pillars.reduce((s, p) => s + (p.weight || 0), 0);
    if (total !== 100) {
      toast({ variant: "destructive", title: "Weights must total 100%", description: `Currently ${total}%.` });
      return;
    }
    try {
      const res = await demoFetch("/api/brand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "savePillars", pillars }),
      });
      if (!res.ok) throw new Error("Save failed");
      toast({ title: "Saved", description: "Content pillars updated." });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Save failed", description: e.message });
    }
  }

  function addPillar() {
    if (!newPillarName.trim()) return;
    setPillars([...pillars, { name: newPillarName.trim(), weight: 0, subtopics: [], is_active: true }]);
    setNewPillarName("");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Brand Settings</h1>
          <p className="text-muted-foreground">Define your professional identity so AI stays on-brand.</p>
        </div>
        <Button onClick={saveProfile} disabled={loading || booting} className="flex items-center gap-2">
          <Save className="h-4 w-4" /> Save profile
        </Button>
      </div>

      {/* First load — never flash placeholder defaults as if they were saved data */}
      {booting ? (
        <div className="space-y-6">
          <div className="rounded-xl border border-input bg-background p-6 space-y-4">
            <div className="h-5 w-48 rounded bg-muted/60 animate-pulse" />
            <div className="grid gap-4 md:grid-cols-2 pt-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="space-y-2">
                  <div className="h-3.5 w-24 rounded bg-muted/50 animate-pulse" />
                  <div className="h-9 w-full rounded-xl bg-muted/40 animate-pulse" />
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-input bg-background p-6 space-y-4">
            <div className="h-5 w-40 rounded bg-muted/60 animate-pulse" />
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-9 w-full rounded-xl bg-muted/40 animate-pulse" />
            ))}
          </div>
        </div>
      ) : (
      <>
      {/* Profile identity */}
      <Card>
        <CardHeader>
          <CardTitle>Professional identity</CardTitle>
          <CardDescription>These facts ground your voice — never presented as expert industry opinion.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="brand-positioning">Positioning</Label>
              <Input
                id="brand-positioning"
                value={profile?.positioning ?? "Technology × Finance × Business × Leadership"}
                onChange={(e) => setProfile({ ...profile, positioning: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="brand-education">Education</Label>
              <Input
                id="brand-education"
                value={profile?.education ?? ""}
                onChange={(e) => setProfile({ ...profile, education: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="brand-stage">Current stage</Label>
              <Input
                id="brand-stage"
                value={profile?.current_stage ?? "Second year"}
                onChange={(e) => setProfile({ ...profile, current_stage: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="brand-location">Location</Label>
              <Input
                id="brand-location"
                value={profile?.location ?? "Ahmedabad, Gujarat, India"}
                onChange={(e) => setProfile({ ...profile, location: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="brand-tone">Writing tone</Label>
            <Input
              id="brand-tone"
              value={profile?.writing_tone ?? "Curious, analytical, human"}
              onChange={(e) => setProfile({ ...profile, writing_tone: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="brand-tech">Technical interests (comma-separated)</Label>
            <Input
              id="brand-tech"
              value={profile?.technical_interests?.join(", ") ?? "C++, DSA, Python, SQL, AI, software engineering"}
              onChange={(e) => setProfile({ ...profile, technical_interests: e.target.value.split(",").map((s: string) => s.trim()).filter(Boolean) })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="brand-career">Career interests (comma-separated)</Label>
            <Input
              id="brand-career"
              value={profile?.career_interests?.join(", ") ?? "FinTech, Quantitative Finance, Product Management"}
              onChange={(e) => setProfile({ ...profile, career_interests: e.target.value.split(",").map((s: string) => s.trim()).filter(Boolean) })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="brand-dislike">Topics I dislike (comma-separated)</Label>
            <Input
              id="brand-dislike"
              value={profile?.topics_dislike?.join(", ") ?? ""}
              onChange={(e) => setProfile({ ...profile, topics_dislike: e.target.value.split(",").map((s: string) => s.trim()).filter(Boolean) })}
            />
            <p className="text-xs text-muted-foreground">Topics here are deprioritized/flagged in research.</p>
          </div>
        </CardContent>
        <CardFooter>
          <Button onClick={saveProfile} disabled={loading}>
            Save identity
          </Button>
        </CardFooter>
      </Card>

      <Separator />

      {/* Content pillars */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div className="min-w-0">
            <CardTitle>Content pillars</CardTitle>
            <CardDescription>Edit weights, add or remove pillars. Total must equal 100%.</CardDescription>
          </div>
          <Badge variant={pillars.reduce((s, p) => s + (p.weight || 0), 0) === 100 ? "secondary" : "destructive"} className="text-[10px]">
            Total: {pillars.reduce((s, p) => s + (p.weight || 0), 0)}%
          </Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          {pillars.length === 0 && (
            <div className="rounded-lg border border-dashed border-input px-4 py-6 text-center">
              <p className="text-sm text-muted-foreground">No pillars yet — add your first content pillar below.</p>
            </div>
          )}
          {pillars.map((p, i) => (
            <div key={i} className="flex items-center gap-3">
              <Input
                aria-label={`Pillar ${i + 1} name`}
                value={p.name}
                onChange={(e) => {
                  const next = [...pillars];
                  next[i] = { ...next[i], name: e.target.value };
                  setPillars(next);
                }}
              />
              <Select value={String(p.weight)} onValueChange={(v: any) => {
                const next = [...pillars];
                next[i] = { ...next[i], weight: Number(v) };
                setPillars(next);
              }}>
                <SelectTrigger className="w-20" aria-label={`Pillar ${i + 1} weight`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[0, 5, 10, 15, 20, 25, 30, 35, 40, 50, 60].map((w) => (
                    <SelectItem key={w} value={String(w)}>{w}%</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <button
                onClick={() => setPillars(pillars.filter((_, j) => j !== i))}
                aria-label={`Remove pillar ${p.name || i + 1}`}
                className="p-1 text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <div className="flex gap-2">
            <Input value={newPillarName} onChange={(e) => setNewPillarName(e.target.value)} placeholder="New pillar name" />
            <Button size="sm" onClick={addPillar}>
              <Plus className="h-3 w-3" /> Add
            </Button>
          </div>
        </CardContent>
        <CardFooter>
          <Button onClick={savePillars} disabled={loading}>
            Save pillars
          </Button>
        </CardFooter>
      </Card>
      </>
      )}
    </div>
  );
}
