"use client";

import type { Status } from "@sazon/screening";
import { Badge } from "@/components/ui/badge";
import { statusLabel } from "@/lib/status";
import { cn } from "@/lib/utils";

type StatusChipProps = {
  status: Status;
  label?: string;
  title?: string;
  className?: string;
} & (
  | { interactive?: false; pressed?: never; onClick?: never }
  | {
      interactive: true;
      pressed?: boolean;
      onClick: () => void;
    }
);

/** Colored status chip for ficha / pipeline — uses `--status-*` tokens. */
export function StatusChip({
  status,
  label,
  title,
  className,
  interactive,
  pressed,
  onClick,
}: StatusChipProps) {
  const text = label ?? statusLabel(status);
  if (interactive) {
    const active = Boolean(pressed);
    return (
      <button
        type="button"
        aria-pressed={active}
        title={title}
        onClick={onClick}
        data-status={status}
        data-active={active ? "true" : "false"}
        className={cn(
          "status-chip inline-flex items-center justify-center gap-1.5 rounded-full border px-2.5 text-xs font-medium",
          className,
        )}
      >
        <span className="status-chip-dot" aria-hidden="true" />
        {text}
      </button>
    );
  }

  return (
    <Badge
      variant="outline"
      title={title}
      className={cn("status-chip", className)}
      data-status={status}
    >
      <span className="status-chip-dot" aria-hidden="true" />
      {text}
    </Badge>
  );
}
