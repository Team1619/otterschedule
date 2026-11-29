import Link from "next/link";

export function BackLink({ href = "/planner", label = "Planner" }: { href?: string; label?: string }) {
  return (
    <Link href={href} className="text-sm text-primary underline">
      ← {label}
    </Link>
  );
}
