"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun, Monitor } from "lucide-react";

type Mode = "light" | "dark" | "system";
const ORDER: Mode[] = ["light", "dark", "system"];
const LABEL: Record<Mode, string> = {
  light: "Light theme",
  dark: "Dark theme",
  system: "System theme",
};
const NEXT: Record<Mode, Mode> = {
  light: "dark",
  dark: "system",
  system: "light",
};

/**
 * Cycles light → dark → system. Mounted with a fixed-size placeholder until
 * hydration so SSR and the first client render always match (next-themes
 * resolves the stored theme only after mount).
 */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const current: Mode = theme === "light" || theme === "dark" ? theme : "system";
  const Icon = !mounted ? Sun : current === "dark" ? Moon : current === "light" ? Sun : Monitor;

  return (
    <button
      onClick={() => setTheme(NEXT[current])}
      className="rounded-xl p-2 text-muted-foreground hover:bg-accent transition-colors"
      title={`Theme: ${LABEL[current]} — click for ${LABEL[NEXT[current]]}`}
      aria-label={`Switch theme (currently ${LABEL[current]})`}
    >
      {mounted ? (
        <Icon className="h-4 w-4" />
      ) : (
        <span className="block h-4 w-4" aria-hidden="true" />
      )}
    </button>
  );
}
