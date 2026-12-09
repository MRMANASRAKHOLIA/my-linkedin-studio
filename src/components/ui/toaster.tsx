"use client";

import * as React from "react";
import { X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type ToastItem = {
  id: string;
  open?: boolean;
  title?: string;
  description?: string;
  variant?: string;
  action?: { label: string; onClick: () => void };
};

const AUTO_DISMISS_MS = 4000;

/**
 * Renders the toast queue maintained by `@/hooks/use-toast`.
 *
 * Deliberately plain DOM (no Radix toast primitives): Radix's ToastRoot
 * renders nothing until its Viewport registers itself with the Provider,
 * which failed silently in this app — so every toast in the product was a
 * no-op. This renderer maps the store directly to positioned cards with a
 * self-managed 4s auto-dismiss, a manual close button, and polite/assertive
 * live regions for screen readers.
 */
export function Toaster() {
  // The hook spreads its index-signature state alongside the action
  // functions, which erases the index signature from the return type —
  // hence the cast.
  const store = useToast() as any;
  const dismissOne = store.dismissOne as (id: string) => void;

  const toasts = Object.values(store).filter(
    (v: any) => typeof v === "object" && v !== null && typeof v.id === "string"
  ) as ToastItem[];

  const visible = toasts.filter((t) => t.open !== false);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] flex flex-col items-center gap-2 p-4 sm:inset-x-auto sm:right-0 sm:top-auto sm:bottom-0 sm:items-end md:max-w-[420px]"
    >
      {visible.map((t) => (
        <ToastCard key={t.id} toast={t} onDismiss={dismissOne} />
      ))}
    </div>
  );
}

function ToastCard({
  toast: t,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}) {
  React.useEffect(() => {
    const timer = setTimeout(() => onDismiss(t.id), AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [t.id, onDismiss]);

  const destructive = t.variant === "destructive";
  const success = t.variant === "success";

  return (
    <div
      role={destructive ? "alert" : "status"}
      className={cn(
        "pointer-events-auto relative flex w-full items-start justify-between gap-4 overflow-hidden rounded-medium border p-4 pr-8 shadow-lg",
        "bg-background text-foreground border-input",
        destructive && "border-destructive/50 bg-destructive text-white",
        success && "border-green-600/40 bg-green-600/15 text-green-700 dark:text-green-400"
      )}
    >
      <div className="grid gap-1 min-w-0">
        {t.title && <div className="text-sm font-semibold">{t.title}</div>}
        {t.description && (
          <div
            className={cn(
              "text-sm",
              destructive ? "text-white/90" : success ? "opacity-90" : "text-muted-foreground"
            )}
          >
            {t.description}
          </div>
        )}
      </div>

      {t.action && (
        <button
          type="button"
          onClick={() => {
            t.action!.onClick();
            onDismiss(t.id);
          }}
          className="inline-flex h-6 shrink-0 items-center justify-center rounded-medium border bg-transparent px-3 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-ring"
        >
          {t.action.label}
        </button>
      )}

      <button
        type="button"
        aria-label="Close notification"
        onClick={() => onDismiss(t.id)}
        className="absolute right-1.5 top-1.5 rounded-medium p-1 opacity-70 hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
