import { useId, type ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./icon";

/**
 * M3 outlined text field, server-rendered with no client script. The label rests inside the
 * field and floats onto the outline when the field has focus or a value (a CSS
 * :placeholder-shown trick, so do not pass `placeholder`; put guidance in `supportingText`).
 * Dates, times and selects always float, because the browser draws their own format.
 * The floating label sits on --field-bg: set it on a container whose color is not the page
 * surface (Card does this).
 */
type FieldProps = {
  label: string;
  supportingText?: React.ReactNode;
  /** An error message: turns the field red and is announced with it. */
  error?: string;
  leadingIcon?: IconName;
  /** Short fixed text after the value, such as "hours". */
  suffix?: string;
  className?: string;
};

const FLOAT_ALWAYS = new Set(["date", "time", "datetime-local", "month", "week", "color", "file"]);

function FieldFrame({
  id,
  label,
  supportingText,
  error,
  leadingIcon,
  suffix,
  floatAlways,
  multiline = false,
  className,
  trailing,
  children,
}: FieldProps & { id: string; floatAlways: boolean; multiline?: boolean; trailing?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={cn("group/field", className)} data-invalid={error ? "" : undefined}>
      <div className="relative">
        {children}
        {leadingIcon && (
          <Icon
            name={leadingIcon}
            className="pointer-events-none absolute top-4 left-3 text-on-surface-variant group-data-invalid/field:text-error"
          />
        )}
        <label
          htmlFor={id}
          className={cn(
            "pointer-events-none absolute left-3 max-w-[calc(100%-1.5rem)] origin-left truncate bg-(--field-bg) px-1 text-on-surface-variant",
            "transition-[top,transform,color] duration-150 ease-standard",
            leadingIcon ? "peer-placeholder-shown:left-11" : "",
            floatAlways
              ? "top-0 -translate-y-1/2 text-body-s"
              : [
                  "top-0 -translate-y-1/2 text-body-s",
                  multiline ? "peer-placeholder-shown:top-7 peer-placeholder-shown:text-body-l" : "peer-placeholder-shown:top-1/2 peer-placeholder-shown:text-body-l",
                  "peer-focus:top-0 peer-focus:left-3 peer-focus:text-body-s",
                ],
            "peer-focus:text-primary group-data-invalid/field:text-error",
          )}
        >
          {label}
        </label>
        {suffix && (
          <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-body-l text-on-surface-variant">
            {suffix}
          </span>
        )}
        {trailing}
      </div>
      {(error || supportingText) && (
        <p
          id={`${id}-support`}
          className={cn("mt-1 px-4 text-body-s", error ? "text-error" : "text-on-surface-variant")}
        >
          {error ?? supportingText}
        </p>
      )}
    </div>
  );
}

const control = (opts: { leadingIcon?: IconName; suffix?: string; trailing?: boolean }) =>
  cn(
    "peer block min-h-14 w-full rounded-shape-xs border border-outline bg-transparent px-4 text-body-l text-on-surface",
    "outline-none transition-[border-color,box-shadow] duration-150 ease-standard placeholder:text-transparent",
    "hover:border-on-surface focus:border-primary focus:shadow-[inset_0_0_0_1px_var(--md-sys-color-primary)]",
    "disabled:border-on-surface/12 disabled:text-on-surface/38",
    "group-data-invalid/field:border-error group-data-invalid/field:focus:shadow-[inset_0_0_0_1px_var(--md-sys-color-error)]",
    opts.leadingIcon && "pl-12",
    (opts.suffix || opts.trailing) && "pr-12",
  );

/** A single-line text field (any input type). */
export function TextField({
  label,
  supportingText,
  error,
  leadingIcon,
  suffix,
  className,
  id: idProp,
  type = "text",
  ...props
}: FieldProps & Omit<ComponentProps<"input">, "placeholder">) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <FieldFrame {...{ id, label, supportingText, error, leadingIcon, suffix, className }} floatAlways={FLOAT_ALWAYS.has(type)}>
      <input
        id={id}
        type={type}
        placeholder=" "
        aria-invalid={error ? true : undefined}
        aria-describedby={error || supportingText ? `${id}-support` : undefined}
        className={cn(control({ leadingIcon, suffix }), "py-4", type === "color" && "h-14 py-2")}
        {...props}
      />
    </FieldFrame>
  );
}

/** A multi-line text field. */
export function TextArea({
  label,
  supportingText,
  error,
  className,
  id: idProp,
  rows = 3,
  ...props
}: Omit<FieldProps, "leadingIcon" | "suffix"> & Omit<ComponentProps<"textarea">, "placeholder">) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <FieldFrame {...{ id, label, supportingText, error, className }} floatAlways={false} multiline>
      <textarea
        id={id}
        rows={rows}
        placeholder=" "
        aria-invalid={error ? true : undefined}
        aria-describedby={error || supportingText ? `${id}-support` : undefined}
        className={cn(control({}), "resize-y pt-4 pb-3 [&:placeholder-shown]:pt-4")}
        {...props}
      />
    </FieldFrame>
  );
}

/** An M3 outlined select: the native <select> (best on phones), dressed as a text field. */
export function Select({
  label,
  supportingText,
  error,
  leadingIcon,
  className,
  id: idProp,
  children,
  ...props
}: Omit<FieldProps, "suffix"> & ComponentProps<"select">) {
  const auto = useId();
  const id = idProp ?? auto;
  return (
    <FieldFrame
      {...{ id, label, supportingText, error, leadingIcon, className }}
      floatAlways
      trailing={
        <Icon name="arrow_drop_down" className="pointer-events-none absolute top-4 right-3 text-on-surface-variant" />
      }
    >
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || supportingText ? `${id}-support` : undefined}
        className={cn(control({ leadingIcon, trailing: true }), "peer appearance-none py-4 [&>option]:bg-surface-container [&>option]:text-on-surface")}
        {...props}
      >
        {children}
      </select>
    </FieldFrame>
  );
}
