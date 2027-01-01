"use client";

import { ActionForm } from "@/components/action-form";
import { LinkButton, Select } from "@/components/m3";
import { showSnackbar } from "@/components/snackbar-host";
import { signUp, undoSignUp } from "@/app/(app)/schedule/actions";
import type { ShiftSignUpProps } from "@/lib/signups/quick";
import { cn } from "@/lib/utils";

/**
 * Sign up for one shift where you found it (a shift's page, Coverage, Home), through the same
 * action, rules and cap question as Schedule. Afterwards a snackbar offers Undo. Already on the
 * shift: Change or drop, which opens Schedule at that shift. `full` (the shift's page) lets
 * someone on two or more subteams pick one; `compact` signs up under the usual one and says which.
 */
export function ShiftSignUp({ variant = "compact", className, ...p }: ShiftSignUpProps & { variant?: "full" | "compact"; className?: string }) {
  if (p.signedUp) {
    return (
      <div className={className}>
        <LinkButton href={p.changeHref} variant="outlined" icon="edit" data-testid="change-shift">
          Change or drop
        </LinkButton>
      </div>
    );
  }
  const pick = variant === "full" && p.subteams.length > 1;
  const name = (id: string) => p.subteams.find((t) => t.id === id)?.name ?? "";
  return (
    <ActionForm
      action={async (prev, form) => {
        const r = await signUp(prev, form);
        // Raised here, not after rendering: the refreshed page may already show Change or
        // drop, or have dropped the shift from its list.
        if (r?.ok && r.signupId) {
          const id = r.signupId;
          const subteam = String(form.get("subteamId") ?? "");
          showSnackbar({
            message: `Signed up for ${p.when}${p.subteams.length > 1 ? ` with ${name(subteam)}` : ""}.`,
            action: {
              label: "Undo",
              onClick: async () => {
                const u = await undoSignUp(id);
                showSnackbar({ message: u?.ok ? "Sign-up undone." : (u?.message ?? "Could not undo.") });
              },
            },
          });
        }
        return r;
      }}
      submitLabel={variant === "full" ? "Sign up for this shift" : "Sign up"}
      submitVariant={variant === "full" ? "filled" : "tonal"}
      submitIcon="event_available"
      testId="quick-sign-up"
      className={cn("flex flex-wrap items-center gap-2 space-y-0 [&>[role=alert]]:basis-full [&>[role=alertdialog]]:basis-full [&>[role=status]]:hidden", className)}
    >
      <input type="hidden" name="shiftId" value={p.shiftId} />
      {pick ? (
        <Select label="Subteam" name="subteamId" defaultValue={p.defaultSubteamId} className="min-w-48 flex-1">
          {p.subteams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      ) : (
        <input type="hidden" name="subteamId" value={p.defaultSubteamId} />
      )}
    </ActionForm>
  );
}
