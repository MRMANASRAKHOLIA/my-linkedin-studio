import { cn } from "@/lib/utils";

/**
 * Shared loading-skeleton block. Hand-rolled `animate-pulse` divs were
 * scattered across pages — this keeps every loading state consistent.
 */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("animate-pulse rounded-md bg-muted/60", className)} {...props} />;
}
