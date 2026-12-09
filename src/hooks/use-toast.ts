"use client";

import * as React from "react";
import type { ToastAction, ToastProps } from "@/components/ui/toast";

const TOAST_LIMIT = 5;

export type Toast = {
  id: string;
  title?: string;
  description?: string;
  action?: ToastAction;
  variant?: "default" | "destructive" | "success";
  open?: boolean;
};

type ToastState = {
  [id: string]: Toast;
};

type ToastStore = {
  toast: (props: Omit<ToastProps, "id">) => {
    id: string;
    dismiss: () => void;
    update: (props: ToastProps) => void;
  };
  dismiss: () => void;
  dismissOne: (id: string) => void;
  subscribe: (listener: (state: ToastState) => void) => () => void;
  state: () => ToastState;
};

const reducer = (
  state: ToastState,
  action: { type: string; toast?: Toast; id?: string }
): ToastState => {
  switch (action.type) {
    case "ADD_TOAST": {
      const next = { ...state, [action.toast!.id]: action.toast } as ToastState;
      // Enforce the limit by dropping the oldest entry (insertion order).
      const keys = Object.keys(next);
      if (keys.length > TOAST_LIMIT) {
        delete next[keys[0]];
      }
      return next;
    }
    case "UPDATE_TOAST":
      return { ...state, [action.id!]: { ...state[action.id!], ...action.toast } } as ToastState;
    case "DISMISS_TOAST": {
      const { id } = action;
      if (id === undefined) {
        return Object.fromEntries(
          Object.entries(state).map(([key, t]) => [key, { ...t, open: false }])
        ) as ToastState;
      }
      if (!state[id]) return state;
      return { ...state, [id]: { ...state[id], open: false } };
    }
    case "REMOVE_TOAST": {
      if (action.id === undefined) return {};
      if (!state[action.id]) return state;
      const { [action.id]: _, ...rest } = state;
      return rest;
    }
    default:
      return state;
  }
};

function createToastStore(): ToastStore {
  let state: ToastState = {};
  const listeners: Array<(state: ToastState) => void> = [];

  const dispatch = (action: Parameters<typeof reducer>[1]) => {
    state = reducer(state, action);
    listeners.forEach((listener) => listener(state));
  };

  const toast = (props: Omit<ToastProps, "id">) => {
    const id = Math.random().toString(36).slice(2, 10);
    const t: Toast = { ...props, id, open: true } as Toast;
    dispatch({ type: "ADD_TOAST", toast: t });
    return {
      id,
      dismiss: () => dispatch({ type: "DISMISS_TOAST", id }),
      update: (p: ToastProps) => dispatch({ type: "UPDATE_TOAST", id, toast: { ...p } as Toast }),
    };
  };

  return {
    toast,
    dismiss: () => dispatch({ type: "DISMISS_TOAST" }),
    // Remove a single toast from the queue (renderer auto-dismiss + close).
    dismissOne: (id: string) => dispatch({ type: "REMOVE_TOAST", id }),
    subscribe: (listener: (state: ToastState) => void) => {
      listeners.push(listener);
      return () => {
        const idx = listeners.indexOf(listener);
        if (idx > -1) listeners.splice(idx, 1);
      };
    },
    state: () => state,
  };
}

/**
 * The toast store MUST be a single instance for the whole app. Next.js can
 * evaluate this module more than once (layout graph vs. page graph), and a
 * plain `const T = createToastStore()` then yields two independent stores:
 * pages dispatch into one while `<Toaster />` subscribes to the other, so
 * toasts silently never appear. Anchoring it on `globalThis` guarantees one
 * store per JS realm no matter how many times the module is evaluated.
 */
const globalRef = globalThis as unknown as { __MLS_TOAST_STORE__?: ToastStore };
const T: ToastStore = (globalRef.__MLS_TOAST_STORE__ ??= createToastStore());

export function useToast() {
  // useSyncExternalStore reads the live store on every change (and during
  // render), so a toast fired before this component mounts is never missed.
  const state = React.useSyncExternalStore(T.subscribe, T.state, T.state);
  return {
    toast: T.toast,
    dismiss: T.dismiss,
    dismissOne: T.dismissOne,
    ...state,
  };
}

export const toast = T.toast;
