"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { createClient } from "@/lib/supabase/client";
import { getDemoUser, signOutDemo } from "@/lib/demo/store";
import {
  FileText,
  GitPullRequest,
  Lightbulb,
  LogOut,
  Menu,
  Search,
  Settings,
  TrendingUp,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { displayNameFromEmail, initialsFromName } from "@/lib/identity";
import { searchAll, type SearchHit } from "@/lib/search";
import { ThemeToggle } from "./theme-toggle";

interface TopbarProps {
  onMenuToggle: () => void;
}

export function Topbar({ onMenuToggle }: TopbarProps) {
  const [userMenu, setUserMenu] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  // Defaults to "Online" so SSR and the first client render match; the real
  // status is applied after mount (avoids a hydration text mismatch).
  const [online, setOnline] = useState(true);
  const router = useRouter();
  const supabase = createClient();

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // ---- global search ----
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [openResults, setOpenResults] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    (async () => {
      const demoUser = getDemoUser();
      if (demoUser) {
        setEmail(demoUser.email);
        return;
      }
      try {
        if (supabase) {
          const { data } = await supabase.auth.getUser();
          setEmail(data.user?.email || null);
        }
      } catch {
        /* not signed in */
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const q = query.trim().toLowerCase();
    if (q.length < 2) {
      setHits([]);
      setOpenResults(false);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      setSearching(true);
      try {
        // Shared with the ⌘K command palette (src/lib/search.ts).
        const results = await searchAll(query);
        setHits(results);
        setOpenResults(true);
      } catch {
        setHits([]);
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  async function handleSignOut() {
    try {
      if (supabase) await supabase.auth.signOut();
    } catch {
      /* ignore — local demo session is cleared below regardless */
    }
    signOutDemo();
    router.push("/auth/login");
    router.refresh();
  }

  function goToHit(hit: SearchHit) {
    setOpenResults(false);
    setQuery("");
    router.push(hit.href);
  }

  const hitIcon = {
    topic: TrendingUp,
    draft: GitPullRequest,
    idea: Lightbulb,
  };

  // Real identity derived from the signed-in account — never a placeholder.
  const name = displayNameFromEmail(email);
  const initials = initialsFromName(name);

  return (
    <header className="sticky top-0 z-50 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-input/50 bg-background px-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onMenuToggle}
          className="rounded-xl p-2 text-muted-foreground hover:bg-accent transition-colors md:hidden"
          aria-label="Toggle sidebar"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="relative w-full max-w-md min-w-0">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => hits.length && setOpenResults(true)}
            onBlur={() => setTimeout(() => setOpenResults(false), 150)}
            placeholder="Search topics, ideas…"
            className="h-9 w-full pl-9 pr-8 rounded-xl border border-input bg-background text-sm outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground"
            aria-label="Search topics, drafts and ideas"
          />
          {query && (
            <button
              onMouseDown={(e) => {
                e.preventDefault();
                setQuery("");
              }}
              className="absolute right-2 top-2.5 text-muted-foreground hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          {openResults && query.trim().length >= 2 && (
            <div className="absolute left-0 right-0 top-11 z-50 overflow-hidden rounded-xl border border-input bg-background shadow-lg">
              {searching ? (
                <div className="px-4 py-3 text-sm text-muted-foreground">Searching…</div>
              ) : hits.length === 0 ? (
                <div className="px-4 py-3 text-sm text-muted-foreground">
                  No matches for “{query}”.
                </div>
              ) : (
                hits.map((hit, i) => {
                  const Icon = hitIcon[hit.type];
                  return (
                    <button
                      key={`${hit.type}-${i}`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        goToHit(hit);
                      }}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-accent transition-colors border-b border-input/50 last:border-0"
                    >
                      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="truncate">{hit.label}</span>
                      <span className="ml-auto shrink-0 text-[10px] uppercase tracking-wide text-muted-foreground">
                        {hit.type}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* ⌘K chip — opens the command palette (see command-palette.tsx) */}
        <button
          onClick={() => window.dispatchEvent(new Event("open-palette"))}
          className="hidden lg:inline-flex items-center gap-1 rounded-lg border border-input bg-muted/40 px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          title="Open command palette (⌘K)"
          aria-label="Open command palette"
        >
          ⌘K
        </button>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <ThemeToggle />
        <Badge
          variant="secondary"
          className="hidden sm:flex items-center gap-1.5 px-2 py-1 text-xs"
          title={online ? "Connected to the internet" : "Offline"}
        >
          <div
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              online ? "bg-green-500 animate-pulse" : "bg-yellow-500"
            )}
          />
          <span>{online ? "Online" : "Offline"}</span>
        </Badge>

        <div className="relative">
          <button
            onClick={() => setUserMenu((p) => !p)}
            className="flex items-center gap-2 rounded-xl p-1.5 text-muted-foreground hover:bg-accent transition-colors"
            aria-label="User menu"
            aria-expanded={userMenu}
          >
            <Avatar className="h-8 w-8">
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            <span className="hidden md:inline text-sm font-medium text-foreground">{name}</span>
          </button>

          {userMenu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setUserMenu(false)} />
              <div className="absolute right-0 top-12 z-50 w-64 overflow-hidden rounded-xl border border-input bg-background shadow-lg">
                <div className="border-b border-input/50 px-4 py-3">
                  <p className="text-sm font-medium">{name}</p>
                  <p className="truncate text-xs text-muted-foreground" title={email || ""}>
                    {email || "Local demo session"}
                  </p>
                </div>
                <button
                  onClick={() => {
                    setUserMenu(false);
                    router.push("/dashboard/brand");
                  }}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-sm hover:bg-accent transition-colors"
                >
                  <FileText className="h-4 w-4 text-muted-foreground" /> Brand Settings
                </button>
                <button
                  onClick={() => {
                    setUserMenu(false);
                    router.push("/dashboard/settings");
                  }}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-sm hover:bg-accent transition-colors"
                >
                  <Settings className="h-4 w-4 text-muted-foreground" /> Settings
                </button>
                <button
                  onClick={() => {
                    setUserMenu(false);
                    handleSignOut();
                  }}
                  className="flex w-full items-center gap-3 border-t border-input/50 px-4 py-2.5 text-sm text-destructive hover:bg-destructive/10 transition-colors"
                >
                  <LogOut className="h-4 w-4" /> Sign out
                </button>
              </div>
            </>
          )}
        </div>

        <button
          onClick={handleSignOut}
          className="rounded-xl p-2 text-muted-foreground hover:bg-accent hover:text-destructive transition-colors"
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
