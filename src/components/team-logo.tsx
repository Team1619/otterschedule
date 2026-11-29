import type { Brand } from "@/lib/brand/assets";
import { cn } from "@/lib/utils";

/**
 * The team's uploaded logo, with its dark-mode version where there is one (the theme picks,
 * through the brand-light / brand-dark rules in globals.css). Decorative: the team's name is
 * always written next to it, so the image has empty alt text. Nothing when no logo is set.
 */
export function TeamLogo({ brand, className }: { brand: Brand; className?: string }) {
  if (!brand.logo) return null;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- uploaded at runtime; served cached by /brand */}
      <img src={brand.logo} alt="" className={cn("w-auto object-contain", brand.logoDark && "brand-light", className)} data-testid="team-logo" />
      {brand.logoDark && (
        // eslint-disable-next-line @next/next/no-img-element -- as above
        <img src={brand.logoDark} alt="" className={cn("brand-dark w-auto object-contain", className)} data-testid="team-logo-dark" />
      )}
    </>
  );
}
