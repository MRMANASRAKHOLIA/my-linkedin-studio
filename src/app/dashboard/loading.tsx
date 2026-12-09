/**
 * Dashboard-wide loading shell: shown while a route segment streams in
 * (server components like Overview) before page-level skeletons take over.
 */
export default function DashboardLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading page">
      <div className="space-y-2">
        <div className="h-7 w-48 rounded-md bg-muted/60 animate-pulse" />
        <div className="h-4 w-72 rounded-md bg-muted/40 animate-pulse" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-input bg-background p-5 space-y-3">
            <div className="h-3.5 w-24 rounded bg-muted/50 animate-pulse" />
            <div className="h-7 w-20 rounded bg-muted/60 animate-pulse" />
            <div className="h-3 w-32 rounded bg-muted/40 animate-pulse" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="h-64 rounded-xl border border-input bg-background p-5 space-y-3">
            <div className="h-4 w-40 rounded bg-muted/50 animate-pulse" />
            <div className="h-40 w-full rounded bg-muted/30 animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}
