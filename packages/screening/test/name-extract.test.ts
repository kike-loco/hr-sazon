import assert from "node:assert/strict";
import { test } from "node:test";
import { extractPatch, missingRequired } from "../src/engine.ts";

test("single token Enrique fills firstName when awaiting firstName", () => {
  const patch = extractPatch("Enrique", new Date(), "firstName");
  assert.equal(patch.firstName, "Enrique");
  assert.ok(!patch.lastName);
  assert.deepEqual(patch.recognized, ["firstName"]);
});

test("single token after firstName fills lastName when awaiting lastName", () => {
  const patch = extractPatch("García", new Date(), "lastName");
  assert.equal(patch.lastName, "García");
});

test("missingRequired moves to lastName after firstName only", () => {
  const profile = { attempts: {}, firstName: "Enrique" };
  assert.equal(missingRequired(profile, ["firstName", "lastName"]), "lastName");
});