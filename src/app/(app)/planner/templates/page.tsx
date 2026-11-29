import { PageHeader } from "@/components/page-header";
import { TemplateManager } from "@/components/template-manager";
import { requirePlanner } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  await requirePlanner();
  return (
    <section className="space-y-6">
      <PageHeader title="Shift templates" back={{ href: "/planner", label: "Planner" }}>
        The weekly pattern. Full-day dates use the Saturday shifts instead of that day&apos;s usual ones.
      </PageHeader>
      <TemplateManager />
    </section>
  );
}
