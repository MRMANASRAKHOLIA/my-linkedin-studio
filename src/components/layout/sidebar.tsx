"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/client";
import { getDemoUser } from "@/lib/demo/store";
import { displayNameFromEmail, initialsFromName } from "@/lib/identity";
import {
  Activity,
  Bell,
  Calendar,
  FileText,
  GitPullRequest,
  LayoutDashboard,
  LayoutGrid,
  Settings,
  TrendingUp,
  Users,
  ChevronLeft,
  CheckCircle2,
  Link as LinkIcon,
  BarChart3,
  Lock,
  Rocket,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV = [
  { name: "Overview", href: "/dashboard", icon: LayoutDashboard },
  { name: "Discover Trends", href: "/dashboard/discover", icon: TrendingUp },
  { name: "Content Ideas", href: "/dashboard/ideas", icon: FileText },
  { name: "AI Writer", href: "/dashboard/writer", icon: GitPullRequest },
  { name: "Content Calendar", href: "/dashboard/calendar", icon: Calendar },
  { name: "Publishing Queue", href: "/dashboard/queue", icon: Activity },
  { name: "Published Posts", href: "/dashboard/published", icon: LinkIcon },
  { name: "Analytics", href: "/dashboard/analytics", icon: BarChart3 },
  { name: "Brand Settings", href: "/dashboard/brand", icon: Users },
  { name: "Integrations", href: "/dashboard/integrations", icon: Lock },
  { name: "Settings", href: "/dashboard/settings", icon: Settings },
] as const;

interface SidebarProps {
  isMobile?: boolean;
  onClose?: () => void;
  /** Rendered only for allowlisted admins — server-derived, never client-guessed. */
  isAdmin?: boolean;
}

export function Sidebar({ isMobile = false, onClose, isAdmin = false }: SidebarProps = {}) {
  const pathname = usePathname();
  const [email, setEmail] = useState<string | null>(null);
  const supabase = createClient();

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

  // Real identity derived from the signed-in account — never a placeholder.
  const name = displayNameFromEmail(email);
  const initials = initialsFromName(name);

  return (
    <aside className="flex h-full w-72 flex-col border-r border-input bg-background">
      <div className="flex h-16 items-center justify-between px-4">
        <Link href="/dashboard" className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-medium bg-primary flex items-center justify-center text-primary-foreground font-bold text-sm">
            ML
          </div>
          <span className="font-semibold tracking-tight">My LinkedIn Studio</span>
        </Link>
        {isMobile && (
          <button
            onClick={onClose}
            className="rounded-medium p-1.5 hover:bg-accent text-muted-foreground"
            aria-label="Close menu"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {(isAdmin
          ? [...NAV, { name: "System Health", href: "/dashboard/admin", icon: ShieldCheck }]
          : NAV
        ).map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.name}
              href={item.href}
              onClick={isMobile ? onClose : undefined}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors group",
                isActive
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-accent hover:text-muted-foreground"
              )}
            >
              <Icon className={cn("h-5 w-5 shrink-0", isActive && "text-primary-foreground")} />
              <span className={cn(isActive ? "" : "opacity-80")}>{item.name}</span>
              {isActive && <Badge variant="secondary" className="ml-auto h-6 w-6">•</Badge>}
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-input/50">
        <Link
          href="/dashboard/settings"
          onClick={isMobile ? onClose : undefined}
          className="flex items-center gap-3 rounded-xl p-2.5 hover:bg-accent cursor-pointer transition-colors"
        >
          <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center text-muted-foreground text-xs font-medium">
            {initials}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground truncate">{name}</p>
            <p className="text-xs text-muted-foreground truncate" title={email || undefined}>
              {email || "Your profile"}
            </p>
          </div>
          <Settings className="h-4 w-4 text-muted-foreground hover:text-primary transition-colors" />
        </Link>
      </div>
    </aside>
  );
}
