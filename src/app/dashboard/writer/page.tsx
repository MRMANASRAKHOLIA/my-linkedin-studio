"use client";
import { demoFetch } from "@/lib/demo/api";
import Link from "next/link";

import { useEffect, useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Separator,
} from "@/components/ui/separator";
import {
  Play,
  Loader2,
  Edit,
  Check,
  X,
  Clock,
  Sparkles,
  MessageCircle,
  Hash,
  Trash2,
  Copy,
  Eye,
  RefreshCw,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { composeCover, shrinkIfLarge } from "@/lib/cover";

interface Draft {
  id: string;
  title: string | null;
  body: string;
  hashtags: string[];
  approach: string;
  reasoning: string;
  profileFitScore: number | null;
  status: string;
  version: number;
  /** AI cover image (public storage URL, or a data: URL in demo mode). */
  image_url?: string | null;
}

export default function WriterPage() {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [activeTab, setActiveTab] = useState<"generate" | "library">("generate");
  const [topicInput, setTopicInput] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const [editingHashtags, setEditingHashtags] = useState("");
  const [schedulingId, setSchedulingId] = useState<string | null>(null);
  // Set by a global-search hit (?q=) so the matched draft is visible.
  const [searchQuery, setSearchQuery] = useState("");
  // Draft id whose cover image is being generated/removed (one at a time —
  // the image model is slow and free-tier limited).
  const [imageBusyId, setImageBusyId] = useState<string | null>(null);

  async function loadLibrary() {
    setLibraryLoading(true);
    try {
      const res = await demoFetch("/api/drafts?action=list", { cache: "no-store" });
      const data = await res.json();
      setDrafts(
        (data.drafts || [])
          .filter((d: any) => d.status !== "rejected")
          .map((d: any) => ({
            id: d.id,
            title: d.title,
            body: d.body,
            hashtags: d.hashtags || [],
            approach: d.approach || "educational",
            reasoning: d.reasoning || "",
            profileFitScore: d.profile_fit_score,
            status: d.status,
            version: d.version,
            image_url: d.image_url ?? null,
          }))
      );
    } catch {
      toast({ variant: "destructive", title: "Failed", description: "Could not load drafts." });
    } finally {
      setLibraryLoading(false);
    }
  }

  useEffect(() => {
    loadLibrary();
    // Prefill topic from ?topic= (e.g. "Draft from this →" on Discover)
    const params = new URLSearchParams(window.location.search);
    const preset = params.get("topic");
    const q = params.get("q");
    if (preset) {
      setTopicInput(preset);
      setActiveTab("generate");
    } else if (q) {
      // Search hit for a draft: land on the library, filtered to it.
      setSearchQuery(q);
      setActiveTab("library");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function generateDrafts() {
    if (!topicInput.trim()) {
      toast({ variant: "destructive", title: "Enter a topic", description: "Type a topic or idea to generate drafts." });
      return;
    }
    setGenerating(true);
    try {
      const res = await demoFetch("/api/drafts?action=generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: topicInput }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Generation failed");
      const newDrafts: Draft[] = (data.drafts || []).map((d: any) => ({
        id: d.id || crypto.randomUUID(),
        title: d.title,
        body: d.body,
        hashtags: d.hashtags || [],
        approach: d.approach,
        reasoning: d.reasoning,
        profileFitScore: d.profile_fit_score,
        status: d.status || "draft",
        version: d.version || 1,
        image_url: d.image_url ?? null,
      }));
      setDrafts((prev) => [...newDrafts, ...prev]);
      setTopicInput("");
      // Show the results immediately — staying on the Generate tab after a
      // successful run makes it look like nothing happened.
      setActiveTab("library");
      const engineLabel =
        data.engine === "gemini"
          ? "generated live with Gemini (free tier)"
          : data.engine === "openai"
            ? "generated with OpenAI"
            : "built from local templates — add GEMINI_API_KEY for original AI drafts";
      toast({
        title: `${newDrafts.length} drafts ready`,
        description: `Drafts ${engineLabel}.`,
      });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Generation failed", description: e.message });
    } finally {
      setGenerating(false);
    }
  }

  async function saveDraft(id: string) {
    const draft = drafts.find((d) => d.id === id);
    if (!draft) return;

    // Persist what the user actually typed in the editor, not the
    // original library copy (the old version PATCHed `draft.body`, so
    // every edit was silently discarded while still toasting "Saved").
    const body = editBody.trim();
    if (!body) {
      toast({ variant: "destructive", title: "Empty post", description: "Post text can't be empty." });
      return;
    }
    const hashtags = editingHashtags
      .split(/[\s,]+/)
      .map((t) => t.trim().replace(/^#+/, ""))
      .filter(Boolean);

    try {
      const res = await demoFetch("/api/drafts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, body, hashtags, status: draft.status }),
      });
      if (!res.ok) throw new Error("Save failed");
      setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, body, hashtags } : d)));
      setEditingId(null);
      toast({ title: "Saved", description: "Draft updated." });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Save failed", description: e.message || "Could not save the draft." });
    }
  }

  async function approveDraft(id: string) {
    try {
      const res = await demoFetch("/api/drafts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: "approved" }),
      });
      if (!res.ok) throw new Error("Approve failed");
      setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, status: "approved" } : d)));
      toast({ title: "Approved", description: "Draft approved for scheduling." });
    } catch {
      toast({ variant: "destructive", title: "Approve failed" });
    }
  }

  async function rejectDraft(id: string) {
    try {
      const res = await demoFetch("/api/drafts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: "rejected" }),
      });
      if (!res.ok) throw new Error("Reject failed");
      setDrafts((prev) => prev.filter((d) => d.id !== id));
      toast({ title: "Rejected", description: "Draft removed from your library." });
    } catch {
      toast({ variant: "destructive", title: "Reject failed", description: "Draft was not removed." });
    }
  }

  async function scheduleDraft(id: string, publishAt: string) {
    if (!publishAt) return;
    try {
      const res = await demoFetch("/api/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draftId: id, publishAt }),
      });
      if (!res.ok) throw new Error("Schedule failed");
      setDrafts((prev) => prev.map((x) => (x.id === id ? { ...x, status: "scheduled" } : x)));
      setSchedulingId(null);
      toast({
        title: "Scheduled",
        description: `Queued for ${new Date(publishAt).toLocaleString("en-IN", {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Kolkata",
        })} IST.`,
      });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Schedule failed", description: e.message });
    }
  }

  function charCount(body: string) {
    return body.length;
  }

  // --- AI cover image: free photo background + premium headline overlay ---
  async function generateImage(draft: Draft) {
    if (imageBusyId) return;
    setImageBusyId(draft.id);
    try {
      const res = await demoFetch("/api/drafts?action=image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: draft.id,
          title: draft.title,
          body: draft.body,
          hashtags: draft.hashtags,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Image generation failed");

      const background = String(data.background || data.image_url || "");
      if (!background) throw new Error("No image came back from the model.");

      // Compose the cover: the background has no text (AI lettering comes
      // out garbled) — the headline is drawn here in Inter, bold uppercase
      // with keyword highlights. Prefer the AI-written hook headline (built
      // to stop the scroll), falling back to the title / first line.
      const firstLine = draft.body.split("\n").map((l) => l.trim()).filter(Boolean)[0];
      const headline = String(data.headline || draft.title || firstLine || "").trim();
      if (!headline) throw new Error("This draft has no text to build a headline from.");
      let url = await composeCover(background, {
        headline,
        chip: draft.hashtags?.[0]?.replace(/^#+/, "") || null,
      });

      if (data.demo) {
        // Demo mode has no storage bucket: shrink to a small JPEG so the
        // image survives reloads without blowing the localStorage quota.
        url = await shrinkIfLarge(url);
        const save = await demoFetch("/api/drafts", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: draft.id, image_url: url }),
        });
        if (!save.ok) {
          throw new Error("Image generated, but saving it locally failed (storage full?).");
        }
      } else {
        // Real mode: send the composed cover up — the server writes it to
        // storage and attaches it to the draft.
        const up = await demoFetch("/api/drafts?action=upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: draft.id, image: url }),
        });
        const upData = await up.json().catch(() => ({}));
        if (!up.ok) throw new Error(upData.error || "Saving the image failed.");
        url = String(upData.image_url || "");
        if (!url) throw new Error("Saving the image failed.");
      }

      const target = draft.id;
      setDrafts((prev) => prev.map((d) => (d.id === target ? { ...d, image_url: url } : d)));
      toast({
        title: "Cover ready",
        description: "Scroll-stopping hook overlaid on an AI photo — it publishes with the post.",
      });
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "Image generation failed",
        description: e?.message || "Try again in a moment.",
      });
    } finally {
      setImageBusyId(null);
    }
  }

  async function removeImage(draft: Draft) {
    if (imageBusyId) return;
    setImageBusyId(draft.id);
    try {
      const res = await demoFetch("/api/drafts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: draft.id, image_url: null }),
      });
      if (!res.ok) throw new Error("Could not remove the image.");
      const target = draft.id;
      setDrafts((prev) => prev.map((d) => (d.id === target ? { ...d, image_url: null } : d)));
      toast({ title: "Image removed", description: "The post will publish as text." });
    } catch (e: any) {
      toast({
        variant: "destructive",
        title: "Remove failed",
        description: e?.message || "Try again.",
      });
    } finally {
      setImageBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">AI Writer</h1>
          <p className="text-muted-foreground">Generate, edit, approve and schedule LinkedIn drafts.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab("generate")}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${activeTab === "generate" ? "bg-primary text-primary-foreground" : "border border-input text-muted-foreground hover:bg-accent"}`}
          >
            Generate
          </button>
          <button
            onClick={() => setActiveTab("library")}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${activeTab === "library" ? "bg-primary text-primary-foreground" : "border border-input text-muted-foreground hover:bg-accent"}`}
          >
            Library
          </button>
        </div>
      </div>

      {activeTab === "generate" ? (
        <GenerateView
          topicInput={topicInput}
          setTopicInput={setTopicInput}
          generating={generating}
          generateDrafts={generateDrafts}
        />
      ) : (
        <>
          {searchQuery && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>
                Showing drafts matching <span className="font-medium text-foreground">“{searchQuery}”</span>
              </span>
              <button
                onClick={() => setSearchQuery("")}
                className="rounded-md border border-input px-2 py-0.5 text-xs hover:bg-accent"
              >
                Clear
              </button>
            </div>
          )}
          <LibraryView
            drafts={
              searchQuery
                ? drafts.filter((d) =>
                    [d.title, d.body, ...(d.hashtags || [])]
                      .filter(Boolean)
                      .some((f) => String(f).toLowerCase().includes(searchQuery.toLowerCase()))
                  )
                : drafts
            }
          loading={libraryLoading}
          onStartGenerate={() => setActiveTab("generate")}
          editingId={editingId}
          setEditingId={setEditingId}
          editBody={editBody}
          setEditBody={setEditBody}
          editingHashtags={editingHashtags}
          setEditingHashtags={setEditingHashtags}
          saveDraft={saveDraft}
          approveDraft={approveDraft}
          rejectDraft={rejectDraft}
          scheduleDraft={scheduleDraft}
          schedulingId={schedulingId}
          setSchedulingId={setSchedulingId}
          charCount={charCount}
          generateImage={generateImage}
          removeImage={removeImage}
          imageBusyId={imageBusyId}
        />
        </>
      )}
    </div>
  );
}

function GenerateView({
  topicInput,
  setTopicInput,
  generating,
  generateDrafts,
}: {
  topicInput: string;
  setTopicInput: (v: string) => void;
  generating: boolean;
  generateDrafts: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Generate drafts from a topic</CardTitle>
        <CardDescription>Enter a topic or paste a research finding. Three drafts will be created across different angles.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-muted-foreground" />
            <label className="text-sm font-medium">Topic / idea</label>
          </div>
          <textarea
            value={topicInput}
            onChange={(e) => setTopicInput(e.target.value)}
            placeholder="e.g. UPI transaction volume crosses ₹20 lakh crore — what it means for FinTech careers"
            rows={3}
            className="rounded-medium border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground"
          />
        </div>
        <Button onClick={generateDrafts} disabled={generating || !topicInput.trim()} className="w-full">
          {generating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Play className="h-4 w-4 mr-2" />}
          Generate 3 drafts
        </Button>
      </CardContent>
    </Card>
  );
}

function LibraryView({
  drafts,
  loading,
  onStartGenerate,
  editingId,
  setEditingId,
  editBody,
  setEditBody,
  editingHashtags,
  setEditingHashtags,
  saveDraft,
  approveDraft,
  rejectDraft,
  scheduleDraft,
  schedulingId,
  setSchedulingId,
  charCount,
  generateImage,
  removeImage,
  imageBusyId,
}: {
  drafts: Draft[];
  loading?: boolean;
  onStartGenerate?: () => void;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  editBody: string;
  setEditBody: (v: string) => void;
  editingHashtags: string;
  setEditingHashtags: (v: string) => void;
  saveDraft: (id: string) => void;
  approveDraft: (id: string) => void;
  rejectDraft: (id: string) => void;
  scheduleDraft: (id: string, publishAt: string) => void;
  schedulingId: string | null;
  setSchedulingId: (id: string | null) => void;
  charCount: (s: string) => number;
  generateImage: (d: Draft) => void;
  removeImage: (d: Draft) => void;
  imageBusyId: string | null;
}) {
  if (loading) {
    return (
      <div className="grid gap-4" aria-busy="true" aria-label="Loading drafts">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-input bg-background p-5 space-y-3">
            <div className="h-4 w-1/3 rounded bg-muted/60 animate-pulse" />
            <div className="space-y-2">
              <div className="h-3 w-full rounded bg-muted/50 animate-pulse" />
              <div className="h-3 w-4/5 rounded bg-muted/50 animate-pulse" />
            </div>
            <div className="flex gap-2 pt-1">
              <div className="h-7 w-20 rounded-xl bg-muted/40 animate-pulse" />
              <div className="h-7 w-20 rounded-xl bg-muted/40 animate-pulse" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (drafts.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-16 text-center">
          <MessageCircle className="h-10 w-10 text-muted-foreground mb-3" />
          <h3 className="font-semibold mb-2">No drafts yet</h3>
          <p className="text-sm text-muted-foreground">Generate your first draft from a topic.</p>
          <Button onClick={onStartGenerate} className="mt-4" size="sm">
            <Sparkles className="h-4 w-4 mr-2" /> Create your first draft
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4">
      {drafts.map((draft) => (
        <DraftCard
          key={draft.id}
          draft={draft}
          isEditing={editingId === draft.id}
          setEditingId={setEditingId}
          editBody={editBody}
          setEditBody={setEditBody}
          editingHashtags={editingHashtags}
          setEditingHashtags={setEditingHashtags}
          saveDraft={saveDraft}
          approveDraft={approveDraft}
          rejectDraft={rejectDraft}
          scheduleDraft={scheduleDraft}
          isScheduling={schedulingId === draft.id}
          setSchedulingId={setSchedulingId}
          charCount={charCount}
          generateImage={generateImage}
          removeImage={removeImage}
          imageBusyId={imageBusyId}
        />
      ))}
    </div>
  );
}

function DraftCard({
  draft,
  isEditing,
  setEditingId,
  editBody,
  setEditBody,
  editingHashtags,
  setEditingHashtags,
  saveDraft,
  approveDraft,
  rejectDraft,
  scheduleDraft,
  isScheduling,
  setSchedulingId,
  charCount,
  generateImage,
  removeImage,
  imageBusyId,
}: {
  draft: Draft;
  isEditing: boolean;
  setEditingId: (id: string | null) => void;
  editBody: string;
  setEditBody: (v: string) => void;
  editingHashtags: string;
  setEditingHashtags: (v: string) => void;
  saveDraft: (id: string) => void;
  approveDraft: (id: string) => void;
  rejectDraft: (id: string) => void;
  scheduleDraft: (id: string, publishAt: string) => void;
  isScheduling: boolean;
  setSchedulingId: (id: string | null) => void;
  charCount: (s: string) => number;
  generateImage: (d: Draft) => void;
  removeImage: (d: Draft) => void;
  imageBusyId: string | null;
}) {
  // Inline scheduling picker defaults. The real default is applied after
  // mount (an SSR/client date mismatch would break hydration).
  const [dateValue, setDateValue] = useState("");
  const [timeValue, setTimeValue] = useState("09:00");

  useEffect(() => {
    if (dateValue) return;
    const ist = new Date(Date.now() + 330 * 60000);
    ist.setUTCDate(ist.getUTCDate() + 1);
    setDateValue(ist.toISOString().slice(0, 10));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function confirmSchedule() {
    // Interpreted as IST wall-clock, converted to a real instant.
    const istInstant = new Date(`${dateValue}T${timeValue}:00+05:30`);
    if (Number.isNaN(istInstant.getTime())) {
      toast({ variant: "destructive", title: "Invalid time", description: "Pick a valid date and time." });
      return;
    }
    scheduleDraft(draft.id, istInstant.toISOString());
  }

  if (isEditing && editBody !== undefined) {
    return (
      <Card className="border-primary">
        <CardHeader className="py-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">Editing draft</CardTitle>
            <Badge variant="outline" className="text-[10px]">{draft.approach} approach</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 py-3">
          <textarea
            value={editBody}
            onChange={(e) => setEditBody(e.target.value)}
            rows={10}
            className="w-full rounded-medium border border-input bg-background px-3 py-2 text-sm font-mono outline-none focus:ring-1 focus:ring-ring"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs text-muted-foreground">{charCount(editBody)} characters</div>
            <div className="flex items-center gap-1">
              <label className="text-xs text-muted-foreground">Hashtags</label>
              <input
                value={editingHashtags}
                onChange={(e) => setEditingHashtags(e.target.value)}
                placeholder="#tag1 #tag2"
                className="rounded-small border border-input bg-background px-2 py-1 text-xs outline-none focus:ring-1 focus:ring-ring w-48"
              />
            </div>
          </div>
          <div className="text-xs text-muted-foreground">{draft.reasoning}</div>
        </CardContent>
        <CardFooter className="py-3">
          <div className="flex items-center justify-between gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditingId(null)}>Cancel</Button>
            <Button size="sm" onClick={() => saveDraft(draft.id)}>Save</Button>
          </div>
        </CardFooter>
      </Card>
    );
  }

  return (
    <Card className="hover:border-primary/50 transition-colors">
      <CardHeader className="flex flex-row items-center justify-between py-3">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-[10px] uppercase tracking-wider">
            {draft.approach.replace(/_/g, " ")}
          </Badge>
          <Badge variant={draft.status === "approved" ? "secondary" : draft.status === "rejected" ? "destructive" : "outline"} className="text-[10px]">
            {draft.status}
          </Badge>
        </div>
        {draft.profileFitScore != null && (
          <span className={cn("text-xs font-mono font-semibold", draft.profileFitScore >= 70 ? "text-green-600 dark:text-green-400" : "text-muted-foreground")}>
            Fit {draft.profileFitScore}
          </span>
        )}
      </CardHeader>
      <CardContent className="py-3">
        {draft.title && <h3 className="font-semibold text-foreground mb-2">{draft.title}</h3>}
        <div className="prose prose-sm text-muted-foreground max-w-none mb-3">
          {draft.body.split("\n\n").map((p, i) => (
            <p key={i} className="mb-2 last:mb-0">{p}</p>
          ))}
        </div>
        {draft.hashtags.length && (
          <div className="flex flex-wrap gap-1 mb-3">
            {draft.hashtags.map((h) => (
              <Badge key={h} variant="secondary" className="text-[10px]">{h}</Badge>
            ))}
          </div>
        )}
        {/* AI cover image — generated from this draft's own content and
            attached automatically when the post publishes. */}
        <div className="mb-3">
          {draft.image_url ? (
            <div className="group relative overflow-hidden rounded-xl border border-input">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={draft.image_url}
                alt={`AI cover image for: ${draft.title || "post draft"}`}
                className="max-h-56 w-full object-cover"
                loading="lazy"
              />
              <div className="absolute right-2 top-2 flex gap-1">
                <button
                  type="button"
                  onClick={() => generateImage(draft)}
                  disabled={imageBusyId != null}
                  title="Regenerate image"
                  aria-label="Regenerate AI cover image"
                  className="rounded-md border border-input bg-background/90 p-1.5 text-muted-foreground shadow-sm hover:bg-accent disabled:opacity-50"
                >
                  {imageBusyId === draft.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => removeImage(draft)}
                  disabled={imageBusyId != null}
                  title="Remove image"
                  aria-label="Remove AI cover image"
                  className="rounded-md border border-input bg-background/90 p-1.5 text-muted-foreground shadow-sm hover:bg-accent disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => generateImage(draft)}
              disabled={imageBusyId != null}
              aria-label="Generate an AI cover image for this draft"
            >
              {imageBusyId === draft.id ? (
                <Loader2 className="h-3 w-3 mr-1.5 animate-spin" />
              ) : (
                <Sparkles className="h-3 w-3 mr-1.5" />
              )}
              {imageBusyId === draft.id ? "Generating image…" : "Generate cover image"}
            </Button>
          )}
        </div>
        <div className="text-xs text-muted-foreground mb-3">{draft.reasoning}</div>
        <Separator />
        {isScheduling && (
          <div className="mb-3 flex flex-wrap items-end gap-3 rounded-xl border border-input bg-background p-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-muted-foreground">Date</label>
              <input
                type="date"
                value={dateValue}
                onChange={(e) => setDateValue(e.target.value)}
                className="rounded-lg border border-input bg-background px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-muted-foreground">Time (IST)</label>
              <input
                type="time"
                value={timeValue}
                onChange={(e) => setTimeValue(e.target.value)}
                className="rounded-lg border border-input bg-background px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
              />
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={confirmSchedule}>
                <Check className="h-3 w-3 mr-1" /> Confirm
              </Button>
              <Button variant="outline" size="sm" onClick={() => setSchedulingId(null)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs text-muted-foreground">{charCount(draft.body)} chars • v{draft.version}</div>
          {draft.status === "scheduled" ? (
            // A scheduled draft is owned by the calendar — approving, editing
            // or rejecting it here would silently desync from the schedule.
            <Link
              href="/dashboard/calendar"
              className="text-xs font-medium text-primary hover:underline"
            >
              View in calendar →
            </Link>
          ) : (
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSchedulingId(isScheduling ? null : draft.id)}
                disabled={draft.status !== "approved"}
              >
                <Clock className="h-3 w-3 mr-1" /> Schedule
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  // Seed the editor with the current draft — without this
                  // the textarea opened empty and users typed into a
                  // box whose contents were never read back.
                  setEditingId(draft.id);
                  setEditBody(draft.body);
                  setEditingHashtags(draft.hashtags.join(" "));
                }}
              >
                <Edit className="h-3 w-3 mr-1" /> Edit
              </Button>
              {draft.status !== "approved" && (
                <Button size="sm" onClick={() => approveDraft(draft.id)}>
                  <Check className="h-3 w-3 mr-1" /> Approve
                </Button>
              )}
              <Button variant="destructive" size="sm" onClick={() => rejectDraft(draft.id)}>
                <X className="h-3 w-3 mr-1" /> Reject
              </Button>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
