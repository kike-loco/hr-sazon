"use client";

import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { writeLocalePreference, type Locale } from "@/lib/locale";
import { cn } from "@/lib/utils";

const flags: { locale: Locale; flag: string; label: string }[] = [
  { locale: "es", flag: "🇪🇸", label: "ES" },
  { locale: "en", flag: "🇺🇸", label: "US" },
];

/** Flag pair for EN/ES — same menu row pattern as the theme toggle. */
export function LanguageToggle({
  className,
  labels,
}: {
  className?: string;
  labels: { language: string; en: string; es: string };
}) {
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function setLocale(next: Locale) {
    if (next === locale) return;
    writeLocalePreference(next);
    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      <span className="sr-only">{labels.language}</span>
      <div className="flex items-center gap-1" role="group" aria-label={labels.language}>
        {flags.map((item) => {
          const active = locale === item.locale;
          const title = item.locale === "en" ? labels.en : labels.es;
          return (
            <button
              key={item.locale}
              type="button"
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-md px-1.5 text-sm transition-colors",
                active
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
              )}
              aria-pressed={active}
              aria-label={title}
              title={title}
              disabled={pending}
              onClick={() => setLocale(item.locale)}
            >
              <span aria-hidden="true" className="text-base leading-none">
                {item.flag}
              </span>
              <span className="text-xs font-medium tracking-wide">{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
