import { BackLink } from "@/components/back-link";

/**
 * Every screen's heading: an optional way back up, the title (headline-small), an optional
 * line of context, and actions on the right from 600px.
 */
export function PageHeader({
  title,
  children,
  back,
  actions,
}: {
  title: React.ReactNode;
  children?: React.ReactNode;
  back?: { href: string; label: string };
  actions?: React.ReactNode;
}) {
  return (
    <div className="space-y-1 pt-2">
      {back && <BackLink href={back.href} label={back.label} />}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <h1 className="text-headline-s text-on-surface">{title}</h1>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children && <div className="max-w-prose text-body-m text-on-surface-variant">{children}</div>}
    </div>
  );
}
