/** Recruiter call picker: ISO instants and duration bounds. NL slots stay UTC-wall elsewhere. */

export function parseCallStart(start: string): Date | null {
  const trimmed = start.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(trimmed)) return null;
  const asDate = new Date(trimmed);
  return Number.isNaN(asDate.getTime()) ? null : asDate;
}

export function clampCallDuration(minutes: unknown): number {
  const value = typeof minutes === "number" ? minutes : Number(minutes);
  if (!Number.isFinite(value)) return 30;
  return Math.min(120, Math.max(15, Math.round(value)));
}
