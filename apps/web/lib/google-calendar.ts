import { deleteGoogleCred, getGoogleCred, type GoogleCred } from "@/lib/google-cred-store";
import {
  googleCalendarFailure,
  isGoogleCredFresh,
  shouldClearGoogleCred,
} from "@/lib/google-calendar-status";

export type InterviewEventInput = {
  recruiterId: string;
  recruiterEmail: string;
  accessToken?: string;
  candidateName: string;
  candidateEmail?: string;
  slot: string;
  durationMinutes?: number;
  timeZone?: string;
};

export type CalendarEventSummary = {
  id: string;
  summary: string;
  start: string;
  end: string;
  htmlLink?: string;
};

function parseSlot(slot: string): Date | null {
  const trimmed = slot.trim();
  // "YYYY-MM-DD HH:mm" (UTC wall from offerSlots)
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})$/);
  if (match) {
    return new Date(`${match[1]}T${match[2]}:${match[3]}:00.000Z`);
  }
  const asDate = new Date(trimmed);
  return Number.isNaN(asDate.getTime()) ? null : asDate;
}

async function resolveToken(
  recruiterId: string,
  accessToken?: string,
): Promise<{ token: string; cred?: GoogleCred } | null> {
  if (accessToken?.trim()) return { token: accessToken.trim() };
  const cred = await getGoogleCred(recruiterId);
  if (!cred?.accessToken || !isGoogleCredFresh(cred.storedAt)) return null;
  return { token: cred.accessToken, cred };
}

export async function createInterviewEvent(
  input: InterviewEventInput,
): Promise<{ ok: true; eventId: string; htmlLink?: string } | { ok: false; error: string }> {
  const start = parseSlot(input.slot);
  if (!start) return { ok: false, error: "slot" };
  const resolved = await resolveToken(input.recruiterId, input.accessToken);
  if (!resolved) return { ok: false, error: "token" };

  const minutes = input.durationMinutes ?? 30;
  const end = new Date(start.getTime() + minutes * 60_000);
  const timeZone = input.timeZone ?? "UTC";
  const attendees: { email: string }[] = [{ email: input.recruiterEmail }];
  if (input.candidateEmail?.includes("@")) {
    attendees.push({ email: input.candidateEmail.trim() });
  }

  const body = {
    summary: `Entrevista HR — ${input.candidateName}`,
    description: `Entrevista con ${input.candidateName} (HR Assist).`,
    start: { dateTime: start.toISOString(), timeZone },
    end: { dateTime: end.toISOString(), timeZone },
    attendees,
    reminders: {
      useDefault: false,
      overrides: [
        { method: "popup", minutes: 30 },
        { method: "email", minutes: 60 },
      ],
    },
  };

  const response = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all",
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${resolved.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );

  if (response.status === 401 || response.status === 403) {
    const text = await response.text().catch(() => "");
    const failure = googleCalendarFailure(response.status, text);
    if (shouldClearGoogleCred(failure.kind)) {
      await deleteGoogleCred(input.recruiterId).catch(() => undefined);
    }
    console.error(JSON.stringify({
      type: "gcal.create_denied",
      status: response.status,
      reason: failure.reason,
    }));
    return { ok: false, error: failure.kind };
  }
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    console.error(JSON.stringify({
      type: "gcal.create_failed",
      status: response.status,
      body: text.slice(0, 300),
    }));
    return { ok: false, error: "api" };
  }

  const event = (await response.json()) as { id?: string; htmlLink?: string };
  if (!event.id) return { ok: false, error: "api" };
  return { ok: true, eventId: event.id, htmlLink: event.htmlLink };
}

export async function listUpcomingEvents(input: {
  recruiterId: string;
  accessToken?: string;
  maxResults?: number;
}): Promise<{ ok: true; events: CalendarEventSummary[] } | { ok: false; error: string }> {
  const resolved = await resolveToken(input.recruiterId, input.accessToken);
  if (!resolved) return { ok: false, error: "token" };

  const params = new URLSearchParams({
    maxResults: String(input.maxResults ?? 12),
    singleEvents: "true",
    orderBy: "startTime",
    timeMin: new Date().toISOString(),
  });
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params}`,
    { headers: { authorization: `Bearer ${resolved.token}` } },
  );
  if (response.status === 401 || response.status === 403) {
    const text = await response.text().catch(() => "");
    const failure = googleCalendarFailure(response.status, text);
    if (shouldClearGoogleCred(failure.kind)) {
      await deleteGoogleCred(input.recruiterId).catch(() => undefined);
    }
    console.error(JSON.stringify({
      type: "gcal.upcoming_denied",
      status: response.status,
      reason: failure.reason,
    }));
    return { ok: false, error: failure.kind };
  }
  if (!response.ok) return { ok: false, error: "api" };

  const body = (await response.json()) as {
    items?: {
      id?: string;
      summary?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }[];
  };
  const events: CalendarEventSummary[] = (body.items ?? [])
    .filter((item) => item.id)
    .map((item) => ({
      id: item.id!,
      summary: item.summary ?? "(sin título)",
      start: item.start?.dateTime ?? item.start?.date ?? "",
      end: item.end?.dateTime ?? item.end?.date ?? "",
      htmlLink: item.htmlLink,
    }));
  return { ok: true, events };
}

export function calendarEmbedUrl(email: string, timeZone = "Europe/Madrid"): string {
  const src = encodeURIComponent(email);
  return `https://calendar.google.com/calendar/embed?src=${src}&ctz=${encodeURIComponent(timeZone)}&mode=WEEK`;
}
