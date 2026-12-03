"use client";

import { useCallback, useSyncExternalStore } from "react";
import { Snackbar } from "@/components/m3";

interface Snack {
  id: number;
  message: string;
  action?: { label: string; onClick: () => void };
}

// One snackbar for the whole app, so it outlives the list item that raised it: after a one-tap
// sign-up the page refreshes, and the shift may leave the list it was in.
let current: Snack | null = null;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Shows a snackbar, replacing any open one. */
export function showSnackbar(s: Omit<Snack, "id">) {
  current = { ...s, id: nextId++ };
  emit();
}

function hide(id: number) {
  if (current?.id !== id) return;
  current = null;
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function SnackbarHost() {
  const snack = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  const id = snack?.id ?? 0;
  const close = useCallback(() => hide(id), [id]);
  return <Snackbar key={id} open={!!snack} message={snack?.message} action={snack?.action} onClose={close} />;
}
