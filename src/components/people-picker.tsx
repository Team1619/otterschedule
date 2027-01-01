"use client";

import { useRef, useState } from "react";
import { AssistChip, Button, Icon, TextField } from "@/components/m3";
import { findPeople } from "@/lib/people/search";

export interface Pickable {
  id: string;
  name: string;
  subteams: string[];
}

const SHOWN = 8;

/**
 * Picks any set of people out of a big team: type a name or a subteam, add matches one by one or
 * all at once. Only the people picked show as chips, so it stays short with hundreds on the
 * roster. Inside a GET form; each pick is sent as `name`.
 */
export function PeoplePicker({ people, picked: initial, name, submitLabel }: { people: Pickable[]; picked: string[]; name: string; submitLabel: string }) {
  const [picked, setPicked] = useState(initial);
  const [query, setQuery] = useState("");
  const search = useRef<HTMLDivElement>(null);
  const byId = new Map(people.map((p) => [p.id, p]));
  const matches = findPeople(people, query).filter((p) => !picked.includes(p.id));

  const add = (ids: string[]) => {
    setPicked((now) => [...now, ...ids]);
    setQuery("");
    search.current?.querySelector("input")?.focus();
  };

  return (
    <div className="space-y-4">
      <div ref={search} className="max-w-xl space-y-2">
        <TextField
          label="Find people"
          type="search"
          leadingIcon="search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          // Enter adds the first match instead of sending the form.
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (matches[0]) add([matches[0].id]);
          }}
          supportingText="A name or a subteam"
        />
        {query.trim() && (
          <div className="overflow-hidden rounded-shape-md border border-outline-variant" data-testid="people-matches">
            <p role="status" className={matches.length ? "sr-only" : "px-4 py-3 text-body-m text-on-surface-variant"}>
              {matches.length ? `${matches.length} found` : "Nobody else matches."}
            </p>
            <ul className="divide-y divide-outline-variant">
              {matches.length > 1 && (
                <li>
                  <button
                    type="button"
                    onClick={() => add(matches.map((p) => p.id))}
                    className="state-layer focus-ring flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left text-label-l text-primary"
                  >
                    <Icon name="groups" className="shrink-0" />
                    Add all {matches.length}
                  </button>
                </li>
              )}
              {matches.slice(0, SHOWN).map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => add([p.id])}
                    className="state-layer focus-ring flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left"
                  >
                    <Icon name="add" className="shrink-0 text-on-surface-variant" />
                    <span className="min-w-0">
                      <span className="block text-body-l text-on-surface">{p.name}</span>
                      <span className="block truncate text-body-m text-on-surface-variant">{p.subteams.join(", ")}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {matches.length > SHOWN && (
              <p className="border-t border-outline-variant px-4 py-2 text-body-s text-on-surface-variant">
                {matches.length - SHOWN} more. Keep typing to narrow it down.
              </p>
            )}
          </div>
        )}
      </div>

      {picked.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-title-s text-on-surface">Picked ({picked.length})</p>
            <Button type="button" variant="text" onClick={() => setPicked([])}>
              Clear
            </Button>
          </div>
          <ul className="flex max-h-48 flex-wrap gap-2 overflow-y-auto p-1" data-testid="people-picked">
            {picked.map((id) => (
              <li key={id}>
                <input type="hidden" name={name} value={id} />
                <AssistChip icon="close" aria-label={`Remove ${byId.get(id)?.name}`} onClick={() => setPicked((now) => now.filter((x) => x !== id))}>
                  {byId.get(id)?.name}
                </AssistChip>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button type="submit" variant="tonal" disabled={picked.length === 0}>
        {submitLabel}
      </Button>
    </div>
  );
}
