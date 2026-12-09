"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

const BRAND_SLOT = {
  sm: { slot: 32, mark: 24, title: "text-sm font-semibold leading-none", subtitle: "text-[10px] leading-none", row: 14 },
  md: { slot: 40, mark: 30, title: "text-base font-semibold leading-none", subtitle: "text-xs leading-none", row: 16 },
  lg: { slot: 48, mark: 36, title: "text-lg font-semibold leading-none", subtitle: "text-xs leading-none", row: 18 },
} as const;

type BrandSize = keyof typeof BRAND_SLOT;

function subscribeDark(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

function useIsDark() {
  return useSyncExternalStore(
    subscribeDark,
    () => document.documentElement.classList.contains("dark"),
    () => false,
  );
}

/** raggen BrandLockup pattern — HR-challenge wordmark + raggen mark assets. */
export function BrandLockup({
  compact = false,
  size = "md",
  href = "/",
  showSubtitle = false,
  subtitle = "Reclutamiento",
  textClassName,
  markId,
  markAlt = "",
}: {
  compact?: boolean;
  size?: BrandSize;
  href?: string;
  showSubtitle?: boolean;
  subtitle?: string;
  textClassName?: string;
  markId?: string;
  markAlt?: string;
}) {
  const dark = useIsDark();
  const tier = BRAND_SLOT[size];
  const src = dark ? "/logo-dark.svg" : "/logo.svg";
  const markHeight = compact ? tier.mark : tier.row;

  const content = (
    <div
      className={cn(
        "inline-grid min-w-0 items-center gap-x-2",
        showSubtitle && !compact ? "gap-y-0.5" : "gap-y-0",
      )}
      style={{ gridTemplateColumns: "auto minmax(0, 1fr)" }}
    >
      <img
        id={markId}
        src={src}
        alt={markAlt}
        width={markHeight}
        height={markHeight}
        className="col-start-1 row-start-1 shrink-0 self-center"
      />
      {compact ? null : (
        <span
          className={cn(
            "col-start-2 row-start-1 self-center truncate text-zinc-900 dark:text-white",
            tier.title,
            textClassName,
          )}
          translate="no"
        >
          HR-challenge
        </span>
      )}
      {showSubtitle && !compact ? (
        <span className={cn("col-start-2 row-start-2 truncate text-muted-foreground", tier.subtitle)}>
          {subtitle}
        </span>
      ) : null}
    </div>
  );

  return (
    <Link
      className="inline-flex rounded-md outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-primary/40"
      href={href}
    >
      {content}
    </Link>
  );
}
