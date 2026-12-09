"use client";

import { useTranslations } from "next-intl";
import type { Status } from "@sazon/screening";
import { statusColumn } from "@/lib/status";

export type StatusCopy = {
  label: string;
  subtitle?: string;
  description: string;
};

/** Localized pipeline / outcomes copy for board, chips, and ficha. */
export function useStatusCopy() {
  const t = useTranslations("status");

  return (id: Status | "outcomes"): StatusCopy => {
    const fallback =
      id === "outcomes"
        ? {
            label: "Routes",
            subtitle: "Close",
            description:
              "Terminal outcomes: hired, rejected, or on hold. Drop onto a sub-route.",
          }
        : statusColumn(id) ?? {
            label: id,
            description: id,
          };

    return {
      label: t(`${id}.label`),
      subtitle: t.has(`${id}.subtitle`) ? t(`${id}.subtitle`) : fallback.subtitle,
      description: t(`${id}.description`),
    };
  };
}
