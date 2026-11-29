"use client";

// Shown when a page or action fails unexpectedly, instead of a blank error screen.
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="space-y-3 py-8 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="text-muted-foreground">Nothing was saved. Try again; if it keeps happening, tell a planner.</p>
      <button onClick={reset} className="min-h-11 rounded-md border border-border px-4 font-medium">
        Try again
      </button>
    </section>
  );
}
