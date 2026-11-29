import { LinkButton } from "@/components/m3";

/** Up one level, to the screen this one belongs to. */
export function BackLink({ href = "/planner", label = "Planner" }: { href?: string; label?: string }) {
  return (
    <LinkButton href={href} variant="text" icon="arrow_back" className="-ml-3">
      {label}
    </LinkButton>
  );
}
