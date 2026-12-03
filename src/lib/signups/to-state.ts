import type { ActionState } from "@/components/action-form";
import type { ChangeResult } from "./service";

export function toState(r: ChangeResult): ActionState {
  if (r.ok) return { ok: true, message: r.message, ...(r.signupId ? { signupId: r.signupId } : {}) };
  if ("warnings" in r) return { ok: false, warnings: r.warnings.map((w) => w.message) };
  return { ok: false, message: r.message };
}
