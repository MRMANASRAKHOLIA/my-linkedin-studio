"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  Calendar,
  LayoutGrid,
  Lightbulb,
  Link2,
  Loader2,
  PenLine,
  Plug,
  Search,
  Settings,
  TrendingUp,
  Users,
} from "lucide-react";
import { searchAll, type SearchHit } from "@/lib/search";
import { cn } from "@/lib/utils";

type PaletteItem = {
  key: string;
  label: string;
  href: string;
  icon: React.ElementType;
  section: "Pages" | "Search";
  hint?: string;
};

const NAV: Array<{ label: string; href: string; icon: React.ElementType }> = [
  { label: "Overview", href: "/dashboard", icon: LayoutGrid },
  { label: "Discover Trends", href: "/dashboard/discover", icon: TrendingUp },
  { label: "Content Ideas", href: "/dashboard/ideas", icon: Lightbulb },
  { label: "AI Writer", href: "/dashboard/writer", icon: PenLine },
  { label: "Content Calendar", href: "/dashboard/calendar", icon: Calendar },
  { label: "Publishing Queue", href: "/dashboard/queue", icon: Activity },
  { label: "Published Posts", href: "/dashboard/published", icon: Link2 },
  { label: "Analytics", href: "/dashboard/analytics", icon: BarChart3 },
  { label: "Brand Settings", href: "/dashboard/brand", icon: Users },
  { label: "Integrations", href: "/dashboard/integrations", icon: Plug },
  { label: "Settings", href: "/dashboard/settings", icon: Settings },
];

const HIT_ICONS: Record<SearchHit["type"], React.ElementType> = {
  topic: TrendingUp,
  draft: PenLine,
  idea: Lightbulb,
};

/**
 * ⌘K / Ctrl+K command palette: instant page navigation plus the same
 * global search the topbar uses (topics, drafts, ideas). Mounted once in
 * the dashboard shell; the topbar's ⌘K chip opens it via a window event.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const pathname = usePathname();

  // Global shortcut + custom open event from the topbar chip.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("open-palette", onOpen);
    };
  }, []);

  // Close on navigation and reset the input each time it opens.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (open) {
      setQuery("");
      setHits([]);
      setActive(0);
      // Focus after paint so the overlay is mounted first.
      const id = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(id);
    }
  }, [open]);

  // Debounced search — same source as the topbar box.
  useEffect(() => {
    if (query.trim().length < 2) {
      setHits([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        setHits(await searchAll(query));
      } catch {
        setHits([]);
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const pages: PaletteItem[] = NAV.filter((n) => !q || n.label.toLowerCase().includes(q)).map(
      (n) => ({ key: `nav:${n.href}`, label: n.label, href: n.href, icon: n.icon, section: "Pages" })
    );
    const search: PaletteItem[] = hits.map((h) => ({
      key: `hit:${h.type}:${h.label}`,
      label: h.label,
      href: h.href,
      icon: HIT_ICONS[h.type],
      section: "Search",
      hint: h.type,
    }));
    return [...pages, ...search];
  }, [query, hits]);

  useEffect(() => {
    setActive(0);
  }, [query, hits.length]);

  function go(item: PaletteItem) {
    setOpen(false);
    router.push(item.href);
  }

  function onInputKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const item = items[active];
      if (item) go(item);
    }
  }

  if (!open) return null;

  let lastSection = "";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-black/50 backdrop-blur-sm px-4 pt-[15vh]"
      onMouseDown={() => setOpen(false)}
      role="presentation"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-input bg-background shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Command palette"
      >
        <div className="flex items-center gap-2 border-b border-input px-4">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onInputKey}
            placeholder="Search or jump to…"
            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            aria-label="Search or jump to a page"
          />
          {searching && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />}
        </div>

        <div className="max-h-[50vh] overflow-y-auto py-2">
          {items.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-muted-foreground">
              {searching ? "Searching…" : `No matches for “${query}”.`}
            </div>
          ) : (
            items.map((item, i) => {
              const showHeader = item.section !== lastSection;
              lastSection = item.section;
              const Icon = item.icon;
              return (
                <div key={item.key}>
                  {showHeader && (
                    <div className="px-4 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {item.section}
                    </div>
                  )}
                  <button
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      go(item);
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors",
                      i === active ? "bg-accent text-foreground" : "text-foreground hover:bg-accent/60"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{item.label}</span>
                    {item.hint && (
                      <span className="ml-auto shrink-0 text-[10px] uppercase tracking-wide text-muted-foreground">
                        {item.hint}
                      </span>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex gap-4 border-t border-input px-4 py-2 text-[11px] text-muted-foreground">
          <span>↑↓ navigate</span>
          <span>↵ open</span>
          <span>esc close</span>
          <span className="ml-auto">{items.length} result{items.length === 1 ? "" : "s"}</span>
        </div>
      </div>
    </div>
  );
}
