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

test("greetings and opt-out are not lastName tokens", () => {
  assert.equal(extractPatch("buenas", new Date(), "lastName").lastName, undefined);
  assert.equal(extractPatch("no me interesa", new Date(), "lastName").lastName, undefined);
  assert.equal(extractPatch("gracias", new Date(), "firstName").firstName, undefined);
});

test("Me llamo case-insensitive fills name", () => {
  const patch = extractPatch("Me llamo Jasinto Pantoja", new Date(), "firstName");
  assert.equal(patch.firstName, "Jasinto");
  assert.equal(patch.lastName, "Pantoja");
});

test("function words are not a full name", () => {
  const patch = extractPatch("oye una duda", new Date(), "firstName");
  assert.equal(patch.firstName, undefined);
});