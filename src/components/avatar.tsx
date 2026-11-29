import { initialsOf } from "@/lib/people/profile";
import { cn } from "@/lib/utils";

/** The URL of a person's picture, or null. `hash` comes from PersonPhoto. */
export function photoUrl(personId: string, hash: string | null | undefined): string | null {
  return hash ? `/people/${personId}/photo?v=${hash}` : null;
}

/**
 * A person's picture, or their initials on primary-container. Decorative: the name is always
 * written beside it (or, on the account button, in its accessible name).
 */
export function Avatar({ name, src, size = 40, className }: { name: string; src: string | null; size?: 24 | 32 | 40 | 96; className?: string }) {
  const box = { 24: "size-6 text-label-s", 32: "size-8 text-label-m", 40: "size-10 text-label-l", 96: "size-24 text-headline-s" }[size];
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- served by /people/<id>/photo, signed-in only
    <img src={src} alt="" className={cn(box, "shrink-0 rounded-shape-full object-cover", className)} data-testid="avatar-photo" />
  ) : (
    <span aria-hidden className={cn(box, "grid shrink-0 place-items-center rounded-shape-full bg-primary-container text-on-primary-container", className)}>
      {initialsOf(name)}
    </span>
  );
}
