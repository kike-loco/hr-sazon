/** Dedicated HR Sazón Google Calendar identity. Never the recruiter primary calendar. */

export const APP_CALENDAR_SUMMARY = "HR Sazón";
export const APP_CALENDAR_SUMMARY_ASCII = "HR Sazon";
export const APP_CALENDAR_DESCRIPTION =
  "Calendario de la app HR Sazón. Solo entrevistas y eventos de reclutamiento.";

export type CalendarListEntry = {
  id?: string;
  summary?: string;
  description?: string;
  primary?: boolean;
  accessRole?: string;
};

export function isPrimaryCalendarId(calendarId: string, recruiterEmail?: string): boolean {
  const id = calendarId.trim().toLowerCase();
  if (!id || id === "primary") return true;
  const email = recruiterEmail?.trim().toLowerCase() ?? "";
  if (email && id === email) return true;
  // Primary calendars use the account email. App calendars use a group id.
  return id.includes("@") && !id.includes("@group.calendar.google.com") && !id.includes("@group.v.calendar.google.com");
}

export function isAppCalendarId(calendarId: string, recruiterEmail?: string): boolean {
  const id = calendarId.trim();
  if (!id || isPrimaryCalendarId(id, recruiterEmail)) return false;
  const lower = id.toLowerCase();
  return lower.endsWith("@group.calendar.google.com") || lower.endsWith("@group.v.calendar.google.com");
}

export function isAppCalendarSummary(summary: string | undefined): boolean {
  const value = summary?.trim() ?? "";
  return value === APP_CALENDAR_SUMMARY || value === APP_CALENDAR_SUMMARY_ASCII;
}

export function isOwnedAppCalendar(
  entry: CalendarListEntry,
  recruiterEmail?: string,
): boolean {
  const id = entry.id?.trim() ?? "";
  if (!id || entry.primary === true) return false;
  if (!isAppCalendarId(id, recruiterEmail)) return false;
  if (!isAppCalendarSummary(entry.summary)) return false;
  const role = entry.accessRole?.trim() ?? "owner";
  return role === "owner";
}

export function pickAppCalendarId(
  entries: CalendarListEntry[],
  options: { storedId?: string; recruiterEmail?: string } = {},
): string | undefined {
  const stored = options.storedId?.trim() ?? "";
  if (stored && isAppCalendarId(stored, options.recruiterEmail)) {
    const storedMatch = entries.find((entry) => entry.id?.trim() === stored);
    if (storedMatch && isOwnedAppCalendar(storedMatch, options.recruiterEmail)) {
      return stored;
    }
  }
  const named = entries.filter((entry) => isOwnedAppCalendar(entry, options.recruiterEmail));
  const described = named.find((entry) =>
    (entry.description ?? "").includes("HR Sazón") || (entry.description ?? "").includes("HR Sazon"),
  );
  return (described ?? named[0])?.id?.trim() || undefined;
}

export function calendarEmbedUrl(calendarId: string, timeZone = "Europe/Madrid"): string {
  const id = calendarId.trim();
  if (!isAppCalendarId(id)) {
    throw new Error("app calendar id required");
  }
  const src = encodeURIComponent(id);
  return `https://calendar.google.com/calendar/embed?src=${src}&ctz=${encodeURIComponent(timeZone)}&mode=WEEK&showCalendars=0`;
}
