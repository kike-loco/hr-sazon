import assert from "node:assert/strict";
import { test } from "node:test";
import type { Candidate } from "@sazon/screening";
import {
  AUTO_RETRY_2H_MS,
  AUTO_RETRY_5H_MS,
  autoModeEnableFollowUpMessage,
  planAutoSilence,
  requiredProfileAskMessage,
  requiredProfileThanksMessage,
  statusNotifyMessage,
} from "./auto-mode.ts";

function cand(partial: Partial<Candidate>): Candidate {
  return {
    id: "c1",
    clientSlug: "sazon",
    channel: "web",
    language: "es",
    status: "screening",
    profile: { attempts: {} },
    messages: [],
    token: "t",
    tokenActive: true,
    cadenceSalt: 1,
    pendingConfirm: null,
    awaiting: "firstName",
    summary: "",
    slots: [],
    emotion: "neutral",
    nudgeSent: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...partial,
  };
}

test("planAutoSilence nudges at 2h then 5h and turns off", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  const base = cand({
    autoMode: true,
    messages: [{ role: "user", body: "hola", at: new Date(now.getTime() - AUTO_RETRY_2H_MS - 1000).toISOString() }],
  });
  const first = planAutoSilence(base, now);
  assert.deepEqual(first, { kind: "nudge", attempt: 1, turnOff: false });

  const afterFirst = { ...base, autoRetryCount: 1 };
  assert.equal(planAutoSilence(afterFirst, now).kind, "none");

  const late = cand({
    autoMode: true,
    autoRetryCount: 1,
    messages: [{ role: "user", body: "hola", at: new Date(now.getTime() - AUTO_RETRY_5H_MS - 1000).toISOString() }],
  });
  assert.deepEqual(planAutoSilence(late, now), { kind: "nudge", attempt: 2, turnOff: true });
});

test("statusNotifyMessage covers screening", () => {
  assert.match(statusNotifyMessage("screening"), /screening/i);
});

test("autoModeEnableFollowUpMessage greets and names the role", () => {
  const text = autoModeEnableFollowUpMessage("Uber eats driver");
  assert.match(text, /hola|nuria/i);
  assert.match(text, /uber eats driver/i);
  assert.match(text, /interesad/i);
  assert.doesNotMatch(text, /dar seguimiento a tu postulación/i);
});

test("requiredProfileAskMessage lists all missing fields", () => {
  assert.match(requiredProfileAskMessage(["pronouns"]), /pronombres/i);
  const multi = requiredProfileAskMessage(["pronouns", "gender", "salaryExpectation"]);
  assert.match(multi, /pronombres/i);
  assert.match(multi, /género|genero/i);
  assert.match(multi, /expectativa/i);
  assert.match(requiredProfileThanksMessage(), /gracias/i);
});
