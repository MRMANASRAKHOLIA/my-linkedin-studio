"use client";

import { useEffect } from "react";

/** Dashboard-scoped error boundary (Next 16 `retry` contract). */
export default function DashboardError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center px-6 text-center">
      <p className="text-5xl font-bold tracking-tight text-destructive">!</p>
      <h1 className="mt-4 text-xl font-semibold text-foreground">This page failed to load</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        Something broke while loading this dashboard screen. Your data is untouched.
      </p>
      <button
        onClick={() => retry()}
        className="mt-6 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 transition-opacity"
      >
        Try again
      </button>
    </div>
  );
}
