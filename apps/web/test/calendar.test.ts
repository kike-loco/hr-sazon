import assert from "node:assert/strict";
import { test } from "node:test";
import {
  googleCalendarFailure,
  isGoogleCredFresh,
  shouldClearGoogleCred,
} from "../lib/google-calendar-status.ts";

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
