import { ActionForm } from "@/components/action-form";
import { Card, TextField } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { prisma } from "@/lib/db";
import { loadFoodOptions } from "@/lib/food-options";
import { canManageFoodOptions } from "@/lib/permissions";
import { FOOD_LABEL_MAX, type FoodKind, type FoodOption } from "@/lib/rules/food";
import { requireAllowed } from "@/lib/session";
import { addFoodOption, removeFoodOption, renameFoodOption } from "./actions";

export const dynamic = "force-dynamic";

/** The team's allergy and diet lists: what people can pick in Settings. Counts only, no names. */
export default async function FoodOptionsPage() {
  await requireAllowed(canManageFoodOptions);
  const options = await loadFoodOptions(prisma);
  const counts = new Map(
    (
      await prisma.$queryRaw<{ key: string; n: bigint }[]>`
        SELECT k AS key, count(*) AS n FROM "Person", unnest("allergens" || "diets") AS k WHERE "active" GROUP BY k`
    ).map((r) => [r.key, Number(r.n)]),
  );
  const lists: { kind: FoodKind; title: string; add: string; list: FoodOption[] }[] = [
    { kind: "DIET", title: "Diets", add: "Add a diet", list: options.diets },
    { kind: "ALLERGY", title: "Allergies", add: "Add an allergy", list: options.allergies },
  ];

  return (
    <section className="space-y-6">
      <PageHeader title="Diets and allergies" back={{ href: "/meals", label: "Meals" }}>
        What members and mentors can pick in Settings, and what the roster file&apos;s <code>diets</code> and{" "}
        <code>allergies</code> columns accept. Renaming keeps everyone&apos;s picks. Removing one takes it off everyone who
        picked it.
      </PageHeader>
      {lists.map((l) => (
        <Card key={l.kind} variant="outlined" className="space-y-3 p-4" data-testid={`food-options-${l.kind}`}>
          <h2 className="text-title-l text-on-surface">{l.title}</h2>
          {l.list.length === 0 ? (
            <p className="text-body-m text-on-surface-variant">None yet: people won&apos;t see this list.</p>
          ) : (
            <ul className="divide-y divide-outline-variant">
              {l.list.map((o) => {
                const n = counts.get(o.key) ?? 0;
                const people = `${n} ${n === 1 ? "person" : "people"}`;
                return (
                  <li key={o.key} className="flex items-start gap-x-1 py-2" data-testid="food-option" data-key={o.key}>
                    <ActionForm
                      action={renameFoodOption}
                      submitLabel="Rename"
                      submitVariant="text"
                      className="flex min-w-0 flex-1 flex-wrap items-start gap-x-1 gap-y-1 space-y-0 [&>button]:mt-2 [&>[role=alert]]:basis-full [&>[role=status]]:basis-full"
                    >
                      <input type="hidden" name="key" value={o.key} />
                      <TextField
                        label="Name"
                        aria-label={`Name of ${o.label}`}
                        name="label"
                        defaultValue={o.label}
                        maxLength={FOOD_LABEL_MAX}
                        required
                        supportingText={`Picked by ${people}`}
                        className="min-w-32 flex-1"
                      />
                    </ActionForm>
                    <ActionForm
                      action={removeFoodOption}
                      submitLabel="Remove"
                      submitVariant="text"
                      submitIcon="delete"
                      className="mt-2 shrink-0 space-y-0"
                      confirm={{
                        title: `Remove ${o.label}?`,
                        body: n ? `It comes off the ${people} who picked it, for good.` : "Nobody has picked it.",
                        confirmLabel: "Remove",
                      }}
                    >
                      <input type="hidden" name="key" value={o.key} />
                    </ActionForm>
                  </li>
                );
              })}
            </ul>
          )}
          <ActionForm action={addFoodOption} submitLabel="Add" submitVariant="tonal" submitIcon="add" testId={`add-food-${l.kind}`} className="max-w-md">
            <input type="hidden" name="kind" value={l.kind} />
            <TextField label={l.add} name="label" maxLength={FOOD_LABEL_MAX} required />
          </ActionForm>
        </Card>
      ))}
    </section>
  );
}
