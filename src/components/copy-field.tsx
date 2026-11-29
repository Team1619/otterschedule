"use client";

import { useState } from "react";
import { Button } from "@/components/m3";

/** A read-only value (a calendar link) with a Copy button that says when it worked. */
export function CopyField({ value, testId, label = "Calendar link" }: { value: string; testId?: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2 medium:flex-row">
      <input
        readOnly
        value={value}
        data-testid={testId}
        aria-label={label}
        onFocus={(e) => e.currentTarget.select()}
        className="min-h-12 w-full min-w-0 rounded-shape-xs border border-outline bg-surface-container-low px-3 font-mono text-body-m text-on-surface outline-none focus:border-primary"
      />
      <Button
        variant="tonal"
        icon={copied ? "check" : "content_copy"}
        className="shrink-0"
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
      </Button>
    </div>
  );
}
