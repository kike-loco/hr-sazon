import { deleteGoogleCred, getGoogleCred, saveGoogleCred, type GoogleCred } from "@/lib/google-cred-store";
import {
  APP_CALENDAR_DESCRIPTION,
  APP_CALENDAR_SUMMARY,
  calendarEmbedUrl,
  isAppCalendarId,
  pickAppCalendarId,
  type CalendarListEntry,
} from "@/lib/google-calendar-app";
import {
  googleCalendarFailure,
  isGoogleCredFresh,
  shouldClearGoogleCred,
} from "@/lib/google-calendar-status";
import { clampCallDuration, parseCallStart } from "@/lib/calendar-slot";

export { clampCallDuration, parseCallStart };

export type InterviewEventInput = {
  recruiterId: string;
  recruiterEmail: string;
  accessToken?: string;
  candidateName: string;
  candidateEmail?: string;
  candidateId?: string;
  slot: string;
  durationMinutes?: number;
  timeZone?: string;
  kind?: "interview" | "call";
};

export type CalendarEventSummary = {
  id: string;
  summary: string;
  start: string;
  end: string;
  htmlLink?: string;
};

export { calendarEmbedUrl };

const CALENDAR_API = "https://www.googleapis.com/calendar/v3";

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
  if (accessToken?.trim()) {
    const cred = await getGoogleCred(recruiterId);
    return { token: accessToken.trim(), cred };
  }
  const cred = await getGoogleCred(recruiterId);
  if (!cred?.accessToken || !isGoogleCredFresh(cred.storedAt)) return null;
  return { token: cred.accessToken, cred };
}

async function calendarRequest(
  token: string,
  url: string,
  init?: RequestInit,
): Promise<Response> {
  return fetch(url, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
}

async function denyOrApi(
  recruiterId: string,
  response: Response,
  logType: string,
  options?: { reconnectOnForbidden?: boolean },
): Promise<{ ok: false; error: string }> {
  const text = await response.text().catch(() => "");
  if (response.status === 401 || response.status === 403) {
    const failure = googleCalendarFailure(response.status, text);
    const kind = options?.reconnectOnForbidden
      && response.status === 403
      && failure.reason !== "accessNotConfigured"
      ? "auth"
      : failure.kind;
    if (shouldClearGoogleCred(kind)) {
      await deleteGoogleCred(recruiterId).catch(() => undefined);
    }
    console.error(JSON.stringify({
      type: logType,
      status: response.status,
      reason: failure.reason,
    }));
    return { ok: false, error: kind };
  }
  console.error(JSON.stringify({
    type: `${logType}_failed`,
    status: response.status,
    body: text.slice(0, 300),
  }));
  return { ok: false, error: "api" };
}

async function listOwnedCalendars(
  token: string,
): Promise<{ ok: true; items: CalendarListEntry[] } | { ok: false; status: number; body: string }> {
  const items: CalendarListEntry[] = [];
  let pageToken = "";
  for (let page = 0; page < 8; page += 1) {
    const params = new URLSearchParams({
      maxResults: "250",
      minAccessRole: "owner",
      showHidden: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await calendarRequest(
      token,
      `${CALENDAR_API}/users/me/calendarList?${params}`,
    );
    if (!response.ok) {
      return { ok: false, status: response.status, body: await response.text().catch(() => "") };
    }
    const body = (await response.json()) as {
      items?: CalendarListEntry[];
      nextPageToken?: string;
    };
    items.push(...(body.items ?? []));
    pageToken = body.nextPageToken?.trim() ?? "";
    if (!pageToken) break;
  }
  return { ok: true, items };
}

async function persistCalendarId(recruiterId: string, cred: GoogleCred | undefined, calendarId: string) {
  const current = cred ?? await getGoogleCred(recruiterId);
  if (!current?.accessToken) return;
  if (current.calendarId === calendarId) return;
  await saveGoogleCred({ ...current, calendarId }).catch(() => undefined);
}

async function createAppCalendar(
  token: string,
): Promise<{ ok: true; calendarId: string } | { ok: false; status: number; body: string }> {
  const response = await calendarRequest(token, `${CALENDAR_API}/calendars`, {
    method: "POST",
    body: JSON.stringify({
      summary: APP_CALENDAR_SUMMARY,
      description: APP_CALENDAR_DESCRIPTION,
      timeZone: "Europe/Madrid",
    }),
  });
  if (!response.ok) {
    return { ok: false, status: response.status, body: await response.text().catch(() => "") };
  }
  const created = (await response.json()) as { id?: string };
  const calendarId = created.id?.trim() ?? "";
  if (!isAppCalendarId(calendarId)) {
    return { ok: false, status: 502, body: "missing calendar id" };
  }
  return { ok: true, calendarId };
}

export async function ensureAppCalendar(input: {
  recruiterId: string;
  recruiterEmail?: string;
  accessToken?: string;
}): Promise<{ ok: true; calendarId: string; token: string } | { ok: false; error: string }> {
  const resolved = await resolveToken(input.recruiterId, input.accessToken);
  if (!resolved) return { ok: false, error: "token" };

  const listed = await listOwnedCalendars(resolved.token);
  if (!listed.ok) {
    if (listed.status === 401 || listed.status === 403) {
      const fake = new Response(listed.body, { status: listed.status });
      return denyOrApi(input.recruiterId, fake, "gcal.list_denied", { reconnectOnForbidden: true });
    }
    console.error(JSON.stringify({ type: "gcal.list_failed", status: listed.status }));
    return { ok: false, error: "api" };
  }

  const existing = pickAppCalendarId(listed.items, {
    storedId: resolved.cred?.calendarId,
    recruiterEmail: input.recruiterEmail ?? resolved.cred?.email,
  });
  if (existing) {
    await persistCalendarId(input.recruiterId, resolved.cred, existing);
    return { ok: true, calendarId: existing, token: resolved.token };
  }

  const created = await createAppCalendar(resolved.token);
  if (!created.ok) {
    if (created.status === 401 || created.status === 403) {
      const fake = new Response(created.body, { status: created.status });
      return denyOrApi(input.recruiterId, fake, "gcal.create_calendar_denied", { reconnectOnForbidden: true });
    }
    console.error(JSON.stringify({ type: "gcal.create_calendar_failed", status: created.status }));
    return { ok: false, error: "api" };
  }

  const relisted = await listOwnedCalendars(resolved.token);
  const reused = relisted.ok
    ? pickAppCalendarId(relisted.items, {
      storedId: created.calendarId,
      recruiterEmail: input.recruiterEmail ?? resolved.cred?.email,
    })
    : created.calendarId;
  const calendarId = reused && isAppCalendarId(reused) ? reused : created.calendarId;
  await persistCalendarId(input.recruiterId, resolved.cred, calendarId);
  return { ok: true, calendarId, token: resolved.token };
}

export async function createInterviewEvent(
  input: InterviewEventInput,
): Promise<
  | { ok: true; eventId: string; htmlLink?: string; calendarId: string }
  | { ok: false; error: string }
> {
  const start = input.kind === "call" ? parseCallStart(input.slot) : parseSlot(input.slot);
  if (!start) return { ok: false, error: "slot" };
  const ensured = await ensureAppCalendar({
    recruiterId: input.recruiterId,
    recruiterEmail: input.recruiterEmail,
    accessToken: input.accessToken,
  });
  if (!ensured.ok) return ensured;
  if (!isAppCalendarId(ensured.calendarId, input.recruiterEmail)) {
    return { ok: false, error: "api" };
  }

  const minutes = input.kind === "call"
    ? clampCallDuration(input.durationMinutes)
    : (input.durationMinutes ?? 30);
  const end = new Date(start.getTime() + minutes * 60_000);
  const timeZone = input.timeZone ?? "UTC";
  const attendees: { email: string }[] = [{ email: input.recruiterEmail }];
  if (input.candidateEmail?.includes("@")) {
    attendees.push({ email: input.candidateEmail.trim() });
  }

  const call = input.kind === "call";
  const candidateId = input.candidateId?.trim();
  const body = {
    summary: call
      ? `Llamada — ${input.candidateName}`
      : `Entrevista HR — ${input.candidateName}`,
    description: call
      ? `Llamada con ${input.candidateName} (HR Sazón).${candidateId ? ` Candidato ${candidateId}.` : ""}`
      : `Entrevista con ${input.candidateName} (HR Assist).${candidateId ? ` Candidato ${candidateId}.` : ""}`,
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

  const calendarId = encodeURIComponent(ensured.calendarId);
  const response = await calendarRequest(
    ensured.token,
    `${CALENDAR_API}/calendars/${calendarId}/events?sendUpdates=all`,
    { method: "POST", body: JSON.stringify(body) },
  );

  if (response.status === 401 || response.status === 403) {
    return denyOrApi(input.recruiterId, response, "gcal.create_denied");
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
  return { ok: true, eventId: event.id, htmlLink: event.htmlLink, calendarId: ensured.calendarId };
}

export async function listUpcomingEvents(input: {
  recruiterId: string;
  recruiterEmail?: string;
  accessToken?: string;
  maxResults?: number;
}): Promise<
  | { ok: true; events: CalendarEventSummary[]; calendarId: string }
  | { ok: false; error: string }
> {
  const ensured = await ensureAppCalendar({
    recruiterId: input.recruiterId,
    recruiterEmail: input.recruiterEmail,
    accessToken: input.accessToken,
  });
  if (!ensured.ok) return ensured;

  const params = new URLSearchParams({
    maxResults: String(input.maxResults ?? 12),
    singleEvents: "true",
    orderBy: "startTime",
    timeMin: new Date().toISOString(),
  });
  const calendarId = encodeURIComponent(ensured.calendarId);
  const response = await calendarRequest(
    ensured.token,
    `${CALENDAR_API}/calendars/${calendarId}/events?${params}`,
  );
  if (response.status === 401 || response.status === 403) {
    return denyOrApi(input.recruiterId, response, "gcal.upcoming_denied");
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
  return { ok: true, events, calendarId: ensured.calendarId };
}
