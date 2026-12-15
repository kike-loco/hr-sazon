import assert from "node:assert/strict";
import { test } from "node:test";
import {
  blankProfile,
  extractProfileRequireable,
  isForwardStatusMove,
  mergeProfileRequireable,
  missingRequiredProfileFields,
  normalizeRequiredProfileFields,
  type Candidate,
} from "../src/index.ts";

function person(over: Partial<Candidate> = {}): Candidate {
  return {
    id: "c1",
    clientSlug: "grupo-sazon",
    channel: "web",
    language: "es",
    status: "screening",
    profile: blankProfile(),
    messages: [],
    token: "tok",
    tokenActive: true,
    cadenceSalt: 1,
    pendingConfirm: null,
    awaiting: "fullName",
    summary: "",
    slots: [],
    emotion: "neutral",
    nudgeSent: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...over,
  };
}

test("normalizeRequiredProfileFields keeps known order", () => {
  assert.deepEqual(
    normalizeRequiredProfileFields(["salaryCurrency", "pronouns", "nope"]),
    ["pronouns", "salaryCurrency"],
  );
});

test("missingRequiredProfileFields lists empty marked fields", () => {
  const candidate = person({
    requiredProfileFields: ["pronouns", "gender", "salaryExpectation", "salaryCurrency"],
    profile: { ...blankProfile(), pronouns: "ella" },
  });
  assert.deepEqual(missingRequiredProfileFields(candidate), [
    "gender",
    "salaryExpectation",
    "salaryCurrency",
  ]);
});

test("extractProfileRequireable parses pronouns gender salary currency", () => {
  const patch = extractProfileRequireable("mis pronombres son ella, soy mujer, expectativa 25000 MXN");
  assert.equal(patch.pronouns, "ella");
  assert.equal(patch.gender, "woman");
  assert.equal(patch.salaryExpectation, 25000);
  assert.equal(patch.salaryCurrency, "MXN");
  const merged = mergeProfileRequireable(blankProfile(), patch);
  assert.equal(merged.pronouns, "ella");
  assert.equal(merged.gender, "woman");
  assert.equal(merged.salaryExpectation, 25000);
  assert.equal(merged.salaryCurrency, "MXN");
});

test("isForwardStatusMove blocks only deeper pipeline moves", () => {
  assert.equal(isForwardStatusMove("screening", "hr_interview"), true);
  assert.equal(isForwardStatusMove("hr_interview", "screening"), false);
  assert.equal(isForwardStatusMove("screening", "rejected"), false);
  assert.equal(isForwardStatusMove("offer", "hired"), true);
});
