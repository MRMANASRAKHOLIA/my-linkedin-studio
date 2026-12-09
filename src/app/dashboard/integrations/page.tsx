"use client";
import { demoFetch } from "@/lib/demo/api";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Link as LinkIcon,
  Loader2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  LogOut,
  ShieldCheck,
  BarChart3,
  Send,
  Users,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";

interface LinkedInStatus {
  configured: boolean;
  connected: boolean;
  tokenExpired: boolean;
  tokenExpiresAt: string | null;
  daysUntilExpiry: number | null;
  connectedAt: string | null;
  scopes: string[];
  publishEnabled: boolean;
  statsEnabled: boolean;
  profileAnalyticsEnabled: boolean;
  accountId: string | null;
  profile: { name: string | null; picture: string | null; email: string | null };
  redirectUri?: string;
  demoMode?: boolean;
}

const ERROR_MESSAGES: Record<string, string> = {
  not_configured: "LinkedIn OAuth isn't configured yet — follow the setup steps below.",
  state: "Sign-in couldn't be verified (state mismatch). Please try connecting again.",
  scope: "LinkedIn refused the requested permissions. Make sure your app has the 'Share on LinkedIn' product.",
  linkedin_signin: "Please sign in first, then connect LinkedIn.",
};

export default function IntegrationsPage() {
  const [status, setStatus] = useState<LinkedInStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  useEffect(() => {
    // Surface the OAuth callback result (`?li=...`) then clean the URL.
    const params = new URLSearchParams(window.location.search);
    const li = params.get("li");
    if (li) {
      const msg = params.get("msg");
      if (li === "connected") {
        toast({
          title: "LinkedIn connected",
          description: "Scheduled posts can now publish automatically.",
        });
      } else if (li === "error") {
        toast({
          variant: "destructive",
          title: "Connection failed",
          description: (msg && (ERROR_MESSAGES[msg] || msg)) || "Unknown LinkedIn error.",
        });
      }
      params.delete("li");
      params.delete("msg");
      const qs = params.toString();
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}${qs ? `?${qs}` : ""}`
      );
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function load() {
    setLoading(true);
    try {
      const res = await demoFetch("/api/integrations/linkedin?action=status", { cache: "no-store" });
      const data = await res.json();
      setStatus(data);
    } catch {
      toast({ variant: "destructive", title: "Failed", description: "Could not load integration status." });
    } finally {
      setLoading(false);
    }
  }

  async function connect() {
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
      if (data.redirectUri) setStatus((s) => (s ? { ...s, redirectUri: data.redirectUri } : s));
    } catch (e: any) {
      toast({ variant: "destructive", title: "Connect failed", description: e.message });
    } finally {
      setConnecting(false);
    }
  }

  async function disconnect() {
    if (!confirm("Disconnect LinkedIn? Automated publishing stops until you reconnect.")) return;
    setDisconnecting(true);
    try {
      const res = await demoFetch("/api/integrations/linkedin", { method: "DELETE" });
      if (!res.ok) throw new Error("Disconnect failed");
      setStatus((s) => (s ? { ...s, connected: false, profile: { name: null, picture: null, email: null } } : s));
      toast({ title: "Disconnected", description: "LinkedIn integration removed." });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Disconnect failed", description: e.message });
    } finally {
      setDisconnecting(false);
    }
  }

  const expiry = status?.tokenExpired
    ? { label: "Token expired — reconnect", cls: "text-destructive" }
    : status?.daysUntilExpiry != null
      ? status.daysUntilExpiry <= 7
        ? { label: `Expires in ${status.daysUntilExpiry} day${status.daysUntilExpiry === 1 ? "" : "s"}`, cls: "text-amber-600" }
        : { label: `Token valid ~${status.daysUntilExpiry} more days`, cls: "text-muted-foreground" }
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Integrations</h1>
          <p className="text-muted-foreground">Connect accounts to publish and fetch analytics.</p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-medium border border-input bg-background px-4 py-2 text-sm font-medium disabled:opacity-60 w-auto self-start"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Refresh
        </button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                LinkedIn
                {status?.connected && !status.tokenExpired && (
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                )}
              </CardTitle>
              <CardDescription>
                Publish approved posts through the official LinkedIn API — tokens stay encrypted on the server.
              </CardDescription>
            </div>
            <Badge variant={status?.connected ? "secondary" : "outline"} className="text-[10px] shrink-0">
              {loading && !status ? "…" : status?.connected ? (status.tokenExpired ? "Reconnect needed" : "Connected") : "Not connected"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading && !status ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading status…
            </div>
          ) : status?.connected ? (
            <>
              {/* Connected: real profile + connection health */}
              <div className="rounded-xl border border-input p-4 space-y-4">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {status.profile.picture ? (
                    <img
                      src={status.profile.picture}
                      alt=""
                      className="h-12 w-12 rounded-full object-cover border border-input"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center text-sm font-semibold">
                      {(status.profile.name || "LI").slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{status.profile.name || "LinkedIn member"}</div>
                    <div className="text-xs text-muted-foreground truncate">
                      {status.profile.email || (status.accountId ? `Person id ${status.accountId.slice(0, 8)}…` : "")}
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-input p-3">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground mb-1">
                      <Send className="h-3.5 w-3.5" /> Auto-publishing
                    </div>
                    <div className="text-sm font-semibold">
                      {status.publishEnabled ? (
                        <span className="text-green-600">Active</span>
                      ) : status.tokenExpired ? (
                        <span className="text-destructive">Expired — reconnect</span>
                      ) : (
                        <span className="text-amber-600">Permission not granted</span>
                      )}
                    </div>
                    <div className={`text-[11px] mt-0.5 ${expiry?.cls || ""}`}>
                      {expiry?.label || "Connected"}
                      {status.connectedAt &&
                        ` · since ${new Date(status.connectedAt).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}`}
                    </div>
                  </div>
                  <div className="rounded-lg border border-input p-3">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground mb-1">
                      <BarChart3 className="h-3.5 w-3.5" /> Post statistics
                    </div>
                    <div className="text-sm font-semibold">
                      {status.statsEnabled ? (
                        <span className="text-green-600">Syncing</span>
                      ) : (
                        <span className="text-amber-600">Not granted yet</span>
                      )}
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      {status.statsEnabled
                        ? "Real impressions & engagement on the Analytics page."
                        : "Analytics shows honest zeros until LinkedIn approves read access for your app."}
                    </div>
                  </div>
                  <div className="rounded-lg border border-input p-3">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground mb-1">
                      <Users className="h-3.5 w-3.5" /> Account statistics
                    </div>
                    <div className="text-sm font-semibold">
                      {status.profileAnalyticsEnabled ? (
                        <span className="text-green-600">Live</span>
                      ) : (
                        <span className="text-amber-600">Not granted yet</span>
                      )}
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      {status.profileAnalyticsEnabled
                        ? "Lifetime followers + all-time totals on the Analytics page."
                        : "Overall account numbers stay locked until LinkedIn approves r_member_profileAnalytics."}
                    </div>
                  </div>
                </div>

                {status.scopes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 items-center">
                    <span className="text-[11px] text-muted-foreground mr-1">Granted scopes:</span>
                    {status.scopes.map((s) => (
                      <code key={s} className="text-[10px] bg-muted rounded px-1.5 py-0.5 font-mono">
                        {s}
                      </code>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-3">
                <Button variant="destructive" onClick={disconnect} disabled={disconnecting} className="flex items-center gap-2">
                  {disconnecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />} Disconnect
                </Button>
                {status.tokenExpired && (
                  <Button onClick={connect} disabled={connecting} className="flex items-center gap-2">
                    {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LinkIcon className="h-4 w-4" />} Reconnect
                  </Button>
                )}
              </div>
            </>
          ) : status?.demoMode ? (
            <div className="rounded-xl border border-input p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-medium">
                <AlertCircle className="h-4 w-4 text-yellow-500" /> Demo mode
              </div>
              <p className="text-sm text-muted-foreground">
                LinkedIn OAuth needs server-side credentials. Add{" "}
                <code className="font-mono text-xs">LINKEDIN_CLIENT_ID</code> and{" "}
                <code className="font-mono text-xs">LINKEDIN_CLIENT_SECRET</code> in Vercel → Settings → Environment
                Variables, then redeploy to connect.
              </p>
            </div>
          ) : !status?.configured ? (
            /* Real mode, credentials missing: exact setup steps. */
            <div className="rounded-xl border border-input p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <ShieldCheck className="h-4 w-4 text-primary" /> Setup required (5 minutes)
              </div>
              <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
                <li>
                  Create an app at{" "}
                  <a href="https://developer.linkedin.com/" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">
                    developer.linkedin.com
                  </a>{" "}
                  and add the products <strong className="text-foreground">“Sign In with LinkedIn using OpenID Connect”</strong> and{" "}
                  <strong className="text-foreground">“Share on LinkedIn”</strong> (add{" "}
                  <strong className="text-foreground">“Community Management API”</strong> too if offered — it enables post statistics).
                </li>
                <li>
                  In <strong className="text-foreground">Auth → OAuth 2.0 tools</strong>, add this Authorized redirect URL:{" "}
                  <code className="block mt-1 text-xs bg-muted rounded px-2 py-1 font-mono break-all">
                    {status?.redirectUri || "https://my-linkedin-studio.vercel.app/api/integrations/linkedin/callback"}
                  </code>
                </li>
                <li>
                  Copy the <strong className="text-foreground">Client ID</strong> and{" "}
                  <strong className="text-foreground">Client Secret</strong> into Vercel environment variables{" "}
                  <code className="text-xs bg-muted rounded px-1.5 py-0.5 font-mono">LINKEDIN_CLIENT_ID</code> and{" "}
                  <code className="text-xs bg-muted rounded px-1.5 py-0.5 font-mono">LINKEDIN_CLIENT_SECRET</code>, then redeploy.
                </li>
                <li>Come back here and click <strong className="text-foreground">Connect LinkedIn</strong>.</li>
              </ol>
              <div className="border-t border-input pt-3">
                <p className="text-xs text-muted-foreground">
                  Until this is done, the app keeps working fully — you schedule posts and confirm them manually from the
                  Queue; Analytics shows honest zeros instead of invented numbers.
                </p>
              </div>
            </div>
          ) : (
            /* Configured, not connected yet. */
            <div className="rounded-xl border border-input p-4 space-y-3">
              <div className="text-sm text-muted-foreground">
                Connect your own LinkedIn account to let the daily scheduler publish due posts automatically through the
                official API. Posts are published server-side — no tokens ever reach the browser.
              </div>
              <div className="text-xs text-muted-foreground">
                Only <code className="font-mono">w_member_social</code> (posting) and basic profile scopes are requested.
                Statistics use the LinkedIn-restricted <code className="font-mono">r_member_postAnalytics</code> and{" "}
                <code className="font-mono">r_member_profileAnalytics</code> permissions — if your app hasn&apos;t been
                approved for them yet, analytics simply shows honest zeros instead of invented numbers.
              </div>
            </div>
          )}

          <div className="flex gap-3">
            {(!status?.connected || status?.tokenExpired) && !loading && (
              <Button onClick={connect} disabled={connecting} className="flex items-center gap-2 w-auto">
                {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <LinkIcon className="h-4 w-4" />}
                {status?.connected && status?.tokenExpired ? "Reconnect LinkedIn" : "Connect LinkedIn"}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Manual publishing fallback</CardTitle>
          <CardDescription>Works with or without a LinkedIn connection.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-start gap-3">
            <AlertCircle className="h-4 w-4 text-yellow-500 mt-0.5 shrink-0" />
            <p className="text-sm text-muted-foreground">
              From the <strong className="text-foreground">Queue</strong>, you can always confirm “Mark published” after
              posting on LinkedIn yourself — everything downstream (Published Posts, Analytics, Overview) stays in sync either way.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
