import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  calendarEmbedUrl,
  isAppCalendarId,
  pickAppCalendarId,
} from "../lib/google-calendar-app.ts";
import {
  googleCalendarFailure,
  isGoogleCredFresh,
  shouldClearGoogleCred,
} from "../lib/google-calendar-status.ts";
import { clampCallDuration, parseCallStart } from "../lib/calendar-slot.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("missing token and expired Google auth ask to reconnect", () => {
  assert.equal(googleCalendarFailure(401, "").kind, "auth");
  assert.equal(shouldClearGoogleCred("auth"), true);
});

test("disabled Calendar API is a load error and keeps the stored token", () => {
  const body = JSON.stringify({
    error: {
      code: 403,
      message:
        "Google Calendar API has not been used in project 1022913294541 before or it is disabled.",
      errors: [{ reason: "accessNotConfigured" }],
      status: "PERMISSION_DENIED",
    },
  });
  const failure = googleCalendarFailure(403, body);
  assert.equal(failure.kind, "api");
  assert.equal(failure.reason, "accessNotConfigured");
  assert.equal(shouldClearGoogleCred(failure.kind), false);
});

test("insufficient Calendar scope asks to reconnect", () => {
  const body = JSON.stringify({
    error: {
      code: 403,
      message: "Request had insufficient authentication scopes.",
      errors: [{ reason: "insufficientPermissions" }],
    },
  });
  const failure = googleCalendarFailure(403, body);
  assert.equal(failure.kind, "auth");
  assert.equal(shouldClearGoogleCred(failure.kind), true);
});

test("stored Google access tokens expire after one hour", () => {
  const storedAt = Date.parse("2026-12-17T06:00:00.000Z");
  assert.equal(isGoogleCredFresh(storedAt, storedAt + 30 * 60_000), true);
  assert.equal(isGoogleCredFresh(storedAt, storedAt + 56 * 60_000), false);
  assert.equal(isGoogleCredFresh(0, storedAt), false);
});

test("app calendar identity rejects primary and reuses HR Sazón", () => {
  assert.equal(isAppCalendarId("primary"), false);
  assert.equal(isAppCalendarId("enry1375@gmail.com"), false);
  assert.equal(isAppCalendarId("abc123@group.calendar.google.com"), true);
  const picked = pickAppCalendarId(
    [
      { id: "enry1375@gmail.com", summary: "HR Sazón", primary: true, accessRole: "owner" },
      { id: "other@group.calendar.google.com", summary: "Personal", accessRole: "owner" },
      {
        id: "hr-sazon@group.calendar.google.com",
        summary: "HR Sazón",
        description: "Calendario de la app HR Sazón. Solo entrevistas y eventos de reclutamiento.",
        accessRole: "owner",
      },
    ],
    { recruiterEmail: "enry1375@gmail.com" },
  );
  assert.equal(picked, "hr-sazon@group.calendar.google.com");
  const stored = pickAppCalendarId(
    [
      {
        id: "stored@group.calendar.google.com",
        summary: "HR Sazón",
        accessRole: "owner",
      },
      {
        id: "newer@group.calendar.google.com",
        summary: "HR Sazón",
        accessRole: "owner",
      },
    ],
    { storedId: "stored@group.calendar.google.com" },
  );
  assert.equal(stored, "stored@group.calendar.google.com");
});

test("embed points at the app calendar id and never the recruiter email", () => {
  const src = calendarEmbedUrl("abc123@group.calendar.google.com");
  assert.match(src, /src=abc123%40group\.calendar\.google\.com/);
  assert.doesNotMatch(src, /enry1375/);
  assert.match(src, /showCalendars=0/);
  assert.throws(() => calendarEmbedUrl("enry1375@gmail.com"));
  assert.throws(() => calendarEmbedUrl("primary"));
});

test("calendar list, embed, create, and scopes stay on the app calendar", () => {
  const page = readFileSync(join(root, "app/calendario/page.tsx"), "utf8");
  const calendar = readFileSync(join(root, "lib/google-calendar.ts"), "utf8");
  const firebase = readFileSync(join(root, "lib/firebase.ts"), "utf8");
  const upcoming = readFileSync(join(root, "app/api/calendar/upcoming/route.ts"), "utf8");
  const store = readFileSync(join(root, "lib/google-cred-store.ts"), "utf8");
  assert.match(page, /calendarEmbedUrl\(calendarId\)/);
  assert.match(page, /isAppCalendarId/);
  assert.doesNotMatch(page, /embedSrc\(email\)/);
  assert.doesNotMatch(calendar, /calendars\/primary/);
  assert.match(calendar, /ensureAppCalendar/);
  assert.match(calendar, /\/calendars\/\$\{calendarId\}\/events/);
  assert.match(calendar, /users\/me\/calendarList/);
  assert.match(firebase, /calendar\.app\.created/);
  assert.match(upcoming, /calendarId: result\.calendarId/);
  assert.match(store, /calendarId/);
  assert.match(store, /cred\.calendarId\?\.trim\(\) \|\| previous\?\.calendarId/);
});

test("recruiter call picker uses ISO instants and bounded duration", () => {
  assert.equal(parseCallStart("2026-12-18 10:00"), null);
  assert.equal(parseCallStart("2026-12-18T10:00"), null);
  const start = parseCallStart("2026-12-18T16:00:00.000Z");
  assert.ok(start);
  assert.equal(start.toISOString(), "2026-12-18T16:00:00.000Z");
  assert.equal(clampCallDuration(undefined), 30);
  assert.equal(clampCallDuration(45), 45);
  assert.equal(clampCallDuration(5), 15);
  assert.equal(clampCallDuration(180), 120);
});

test("candidate card can schedule a call onto the app calendar only", () => {
  const board = readFileSync(join(root, "components/board.tsx"), "utf8");
  const route = readFileSync(join(root, "app/api/candidates/[id]/call/route.ts"), "utf8");
  const calendar = readFileSync(join(root, "lib/google-calendar.ts"), "utf8");
  assert.match(board, /data-action="schedule-call"/);
  assert.match(board, /data-form="schedule-call"/);
  assert.match(board, /data-action="reconnect-calendar-call"/);
  assert.match(board, /\/api\/candidates\/\$\{callId\}\/call/);
  assert.match(board, /callDisconnected/);
  assert.match(route, /createInterviewEvent/);
  assert.match(route, /kind: "call"/);
  assert.match(route, /isAppCalendarId\(result\.calendarId/);
  assert.doesNotMatch(route, /calendars\/primary/);
  assert.match(calendar, /Llamada — \$\{input\.candidateName\}/);
  assert.match(calendar, /isAppCalendarId\(ensured\.calendarId/);
});

test("calendar pane scrolls inside the locked app shell", () => {
  const css = readFileSync(join(root, "app/globals.css"), "utf8");
  const page = readFileSync(join(root, "app/calendario/page.tsx"), "utf8");
  assert.match(page, /className="calendar-page"/);
  assert.match(page, /className="calendar-stage"/);
  assert.match(page, /className="calendar-board"/);
  assert.match(page, /className="calendar-upcoming/);
  assert.match(page, /reconnectCalendar/);
  assert.match(css, /\.wrap:has\(\.calendar-page\)\s*\{[^}]*overflow:\s*clip/);
  assert.match(css, /\[data-slot="sidebar-inset"\]:has\(\.calendar-page\)\s*\{[^}]*overflow:\s*clip/);
  assert.match(css, /\.calendar-page\s*\{[^}]*overflow:\s*clip/);
  assert.match(css, /\.calendar-board\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(css, /\.calendar-upcoming\s*\{[^}]*overflow-y:\s*auto/);
});
