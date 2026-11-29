import { BackLink } from "@/components/back-link";
import { TemplateManager } from "@/components/template-manager";
import { requirePlanner } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  await requirePlanner();
  return (
    <section className="space-y-4">
      <BackLink />
      <div>
        <h1 className="text-2xl font-semibold">Shift templates</h1>
        <p className="text-muted-foreground">
          The weekly pattern. Full-day dates use the Saturday shifts instead of that day&apos;s usual ones.
        </p>
      </div>
      <TemplateManager />
    </section>
  );
}
