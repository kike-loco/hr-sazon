import { isStatus, STATUSES, type Status } from "@sazon/screening";

export type Prefill = {
  id: string;
  status: Status;
  /** English body; may include `{{placeholders}}`. */
  textEn: string;
  /** Spanish body; may include `{{placeholders}}`. */
  textEs: string;
  updatedAt: string;
};

export function isPrefill(value: unknown): value is Prefill {
  if (!value || typeof value !== "object") return false;
  const row = value as Prefill;
  return (
    typeof row.id === "string"
    && isStatus(row.status)
    && typeof row.textEn === "string"
    && typeof row.textEs === "string"
    && typeof row.updatedAt === "string"
  );
}

export function sortPrefills(prefills: Prefill[]): Prefill[] {
  return [...prefills].sort((a, b) => {
    const ai = STATUSES.indexOf(a.status);
    const bi = STATUSES.indexOf(b.status);
    if (ai !== bi) return ai - bi;
    return a.updatedAt.localeCompare(b.updatedAt);
  });
}

/** Texts for a status + locale (Spanish falls back to English and vice versa). */
export function textsForStatus(
  prefills: Prefill[],
  status: Status,
  locale: "en" | "es",
): string[] {
  return prefills
    .filter((row) => row.status === status)
    .map((row) => {
      const primary = locale === "en" ? row.textEn : row.textEs;
      const fallback = locale === "en" ? row.textEs : row.textEn;
      return (primary.trim() || fallback.trim());
    })
    .filter(Boolean);
}
