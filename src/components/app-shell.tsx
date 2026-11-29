import Link from "next/link";
import { signOut } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { isPlanner, kindLabel, navItemsFor, type Viewer } from "@/lib/permissions";

export function AppShell({ viewer, children }: { viewer: Viewer; children: React.ReactNode }) {
  const items = navItemsFor(viewer);
  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col">
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="flex items-center justify-between gap-2 px-4 py-2">
          <Link href="/" className="font-semibold">
            OtterSchedule
          </Link>
          <div className="flex items-center gap-2 text-sm">
            <span className="truncate text-muted-foreground" data-testid="viewer-name">
              {viewer.displayName} · {kindLabel(viewer.kind)}
              {isPlanner(viewer) ? " · Planner" : ""}
            </span>
            <form action={signOut}>
              <Button variant="ghost" type="submit" className="min-h-9 px-2">
                Sign out
              </Button>
            </form>
          </div>
        </div>
        <nav aria-label="Main" className="overflow-x-auto px-2 pb-2">
          <ul className="flex gap-1">
            {items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="inline-flex min-h-10 items-center rounded-md px-3 text-sm whitespace-nowrap hover:bg-muted"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
