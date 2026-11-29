"use client";

import { useState } from "react";
import { inputClass } from "@/components/action-form";

export function CopyField({ value, testId }: { value: string; testId?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-2">
      <input readOnly value={value} data-testid={testId} aria-label="Calendar link" className={`${inputClass} font-mono text-sm`} onFocus={(e) => e.currentTarget.select()} />
      <button
        type="button"
        className="min-h-11 shrink-0 rounded-md border border-border px-4 font-medium"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
