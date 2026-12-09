"use client";

import * as React from "react";
import * as ToastPrimitives from "@radix-ui/react-toast";
import { cn } from "@/lib/utils";

export type ToastAction = {
  label: string;
  onClick: () => void;
};

export type ToastProps = {
  id?: string;
  title?: string;
  description?: string;
  action?: ToastAction;
  variant?: "default" | "destructive" | "success";
};

export type Toast = {
  id: string;
  title?: string;
  description?: string;
  action?: ToastAction;
  variant?: "default" | "destructive" | "success";
  open?: boolean;
};

const Action = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement>
>(({ className, ...props }, ref) => (
  <button
    ref={ref}
    className={cn(
      "inline-flex h-6 shrink-0 items-center justify-center rounded-medium border border-input bg-transparent px-3 text-xs font-medium transition-colors hover:bg-muted hover:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:opacity-50",
      className
    )}
    {...props}
  />
));
Action.displayName = "Action";

const Close = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement>
>(({ className, ...props }, ref) => (
  <button
    ref={ref}
    className={cn(
      "inline-flex shrink-0 items-center justify-center rounded-medium p-1 text-muted-foreground hover:text-muted-foreground/90",
      className
    )}
    {...props}
  >
    <span className="sr-only">Close</span>
  </button>
));
Close.displayName = "Close";

export { Action, Close };
