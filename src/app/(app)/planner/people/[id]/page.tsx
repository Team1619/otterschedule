import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { BackLink } from "@/components/back-link";
import { Banner } from "@/components/m3";
import { RepeatNotices } from "@/components/repeat-notices";
import { plannerResetCalendarLink } from "@/app/(app)/my-shifts/calendar-link/actions";
import { Avatar, photoUrl } from "@/components/avatar";
import { plannerRemovePhoto, plannerSubteamsToRoster, plannerUpdateFood } from "../actions";
import { FoodFields } from "@/components/food-fields";
import { Disclosure } from "@/components/m3";
import { prisma } from "@/lib/db";
import { PersonWeek } from "@/components/person-week";
import { mondayOf, pickDate } from "@/lib/calendar/weeks";
import { zonedDate } from "@/lib/dates";
import Link from "next/link";
import { isAdmin, kindLabel } from "@/lib/permissions";
import { foodLabels } from "@/lib/rules/food";
import { loadFoodOptions } from "@/lib/food-options";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { loadWeekPerson } from "@/lib/signups/load-person";
import { NoSeason } from "@/components/no-season";

export const dynamic = "force-dynamic";

export default async function PlannerPersonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ week?: string; added?: string; run?: string; undone?: string; dropped?: string }>;
}) {
  const viewer = await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const { id } = await params;
  const person = await loadWeekPerson(id, season.id);
  if (!person || person.kind === "VOLUNTEER") notFound();
  const sp = await searchParams;
  const { week } = sp;
  const monday = mondayOf(pickDate(week, zonedDate(new Date(), season.timeZone), season));
  const foodOptions = await loadFoodOptions(prisma);
  const profile = await prisma.person.findUniqueOrThrow({
    where: { id: person.id },
    select: { rosterName: true, nameChosen: true, pronouns: true, subteamsChosen: true, allergens: true, diets: true, foodNote: true, foodChosen: true, photo: { select: { hash: true } } },
  });

  return (
    <section className="space-y-6">
      <div className="space-y-1 pt-2">
        <BackLink href="/planner/people" label="People" />
        <div className="flex items-center gap-3">
          <Avatar name={person.displayName} src={photoUrl(person.id, profile.photo?.hash)} />
          <h1 className="text-headline-s text-on-surface" data-testid="person-name">
            {person.displayName}
            {profile.pronouns && <span className="text-title-m text-on-surface-variant"> ({profile.pronouns})</span>}
          </h1>
        </div>
        {profile.nameChosen && <p className="text-body-m text-on-surface-variant">Roster name: {profile.rosterName}</p>}
        {isAdmin(viewer) && (
          <Link href={`/admin/people/${person.id}`} className="focus-ring inline-flex rounded-shape-sm text-title-s text-primary">
            Manage everything about them
          </Link>
        )}
        <p className="text-body-m text-on-surface-variant">
          {kindLabel(person.kind)} · {person.email}
          {person.active ? "" : " · Inactive"}
          {person.memberships.length ? ` · ${person.memberships.map((m) => m.subteam.name).join(", ")}` : ""}
        </p>
      </div>
      <Banner tone="info">
        Your changes are recorded with your name. You will be warned before saving anything that breaks a rule.
      </Banner>
      <RepeatNotices personId={person.id} season={season} mode="planner" params={sp} />
      {/* Only whether a link exists is read here, never the link itself. */}
      {(await prisma.person.count({ where: { id: person.id, calendarToken: { not: null } } })) > 0 && (
        <ActionForm
          action={plannerResetCalendarLink}
          submitLabel="Turn off their calendar link"
          submitVariant="outlined"
          submitIcon="link"
          confirm={{
            title: "Turn off their calendar link?",
            body: "Their calendar link stops working, wherever it was added. They can make a new one.",
            confirmLabel: "Turn off",
          }}
          testId="planner-reset-link"
        >
          <input type="hidden" name="personId" value={person.id} />
        </ActionForm>
      )}
      {profile.subteamsChosen && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-body-m text-on-surface-variant">They set their own subteams, so roster imports leave them alone.</p>
          <ActionForm action={plannerSubteamsToRoster} submitLabel="Use the roster's subteams" submitVariant="text" className="space-y-0">
            <input type="hidden" name="personId" value={person.id} />
          </ActionForm>
        </div>
      )}
      {profile.photo && (
        <ActionForm
          action={plannerRemovePhoto}
          submitLabel="Remove their picture"
          submitVariant="text"
          submitIcon="delete"
          confirm={{ title: "Remove their picture?", body: "Their initials show instead. They can upload another.", confirmLabel: "Remove" }}
        >
          <input type="hidden" name="personId" value={person.id} />
        </ActionForm>
      )}
      <Disclosure
        summary="Diets and allergies"
        supporting={
          <span data-testid="planner-food-summary">
            {foodLabels(foodOptions, profile).join(", ") ||
              (profile.foodNote ? "See the note" : "Nothing noted")}
          </span>
        }
        icon="restaurant"
      >
        <div className="space-y-4">
          <p className="text-body-m text-on-surface-variant">
            {profile.foodChosen
              ? "Set in the app, so roster imports leave these alone."
              : "Until they or a planner change these here, they follow the roster."}{" "}
            Only meal coordinators and planners see them.
          </p>
          <ActionForm action={plannerUpdateFood} testId="planner-food-form">
            <input type="hidden" name="personId" value={person.id} />
            <FoodFields food={profile} options={foodOptions} />
          </ActionForm>
        </div>
      </Disclosure>
      <PersonWeek person={person} season={season} week={monday} mode="planner" basePath={`/planner/people/${person.id}`} />
    </section>
  );
}
