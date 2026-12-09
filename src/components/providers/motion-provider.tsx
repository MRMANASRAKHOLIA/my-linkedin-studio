"use client";

import { MotionConfig } from "framer-motion";

/**
 * Makes every framer-motion animation respect the OS "reduce motion"
 * setting (`reducedMotion="user"`), matching the CSS guard in globals.css.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
