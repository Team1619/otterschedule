"use client";

import { Button } from "@/components/m3";

// Shown when a page or action fails unexpectedly, instead of a blank error screen.
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="flex flex-col items-center gap-4 py-12 text-center">
      <h1 className="text-headline-s text-on-surface">Something went wrong</h1>
      <p className="max-w-prose text-body-l text-on-surface-variant">
        Nothing was saved. Try again; if it keeps happening, tell a planner.
      </p>
      <Button variant="tonal" icon="refresh" onClick={reset}>
        Try again
      </Button>
    </section>
  );
}
