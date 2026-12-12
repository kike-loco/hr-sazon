import assert from "node:assert/strict";
import { test } from "node:test";
import {
  LOCKED_REQUIRED_FIELDS,
  missingRequired,
  needsReGreet,
  normalizeRequiredFields,
  requiredFieldsDelta,
  withReGreetPrefix,
  type Profile,
} from "../src/index.ts";

const empty: Profile = { attempts: {} };

test("normalizeRequiredFields always locks firstName+lastName", () => {
  assert.deepEqual(normalizeRequiredFields([]), [...LOCKED_REQUIRED_FIELDS]);
  assert.deepEqual(normalizeRequiredFields(["cv", "firstName"]), ["firstName", "lastName", "cv"]);
  assert.deepEqual(normalizeRequiredFields(["nope", "email"]), ["firstName", "lastName", "email"]);
});

test("missingRequired respects job list and skips locked when filled", () => {
  assert.equal(missingRequired(empty, ["firstName", "lastName"]), "firstName");
  const named: Profile = {
    attempts: {},
    firstName: "Ana",
    lastName: "Pérez",
    fullName: "Ana Pérez",
  };
  assert.equal(missingRequired(named, ["firstName", "lastName"]), null);
  assert.equal(missingRequired(named, ["firstName", "lastName", "cv"]), "cv");
  assert.equal(missingRequired(named, ["firstName", "lastName", "cv"], "https://cv.example/x"), null);
});

test("missingRequired stops asking unchecked optional fields", () => {
  const named: Profile = {
    attempts: {},
    firstName: "Ana",
    lastName: "Pérez",
  };
  assert.equal(missingRequired(named, ["firstName", "lastName", "hasLicense"]), "hasLicense");
  assert.equal(missingRequired(named, ["firstName", "lastName"]), null);
});

test("requiredFieldsDelta detects newly added job requirements", () => {
  assert.deepEqual(
    requiredFieldsDelta(["firstName", "lastName", "cv"], ["firstName", "lastName"]),
    ["cv"],
  );
  assert.deepEqual(
    requiredFieldsDelta(["firstName", "lastName"], ["firstName", "lastName", "cv"]),
    [],
  );
  // First contact: no seen snapshot yet → no "acabo de darme cuenta" delta.
  assert.deepEqual(requiredFieldsDelta(["firstName", "lastName", "cv"], undefined), []);
  assert.deepEqual(requiredFieldsDelta(["firstName", "lastName", "cv"], []), []);
});

test("needsReGreet after ~10h gap and withReGreetPrefix", () => {
  const now = Date.parse("2026-12-12T12:00:00.000Z");
  const recent = [
    { role: "assistant" as const, body: "hola", at: "2026-12-12T08:00:00.000Z" },
    { role: "user" as const, body: "hola", at: "2026-12-12T12:00:00.000Z" },
  ];
  assert.equal(needsReGreet(recent, now), false);

  const stale = [
    { role: "assistant" as const, body: "¿me pasas tu nombre?", at: "2026-12-11T20:00:00.000Z" },
    { role: "user" as const, body: "hola", at: "2026-12-12T12:00:00.000Z" },
  ];
  assert.equal(needsReGreet(stale, now), true);
  assert.match(withReGreetPrefix("¿me pasas tu nombre?", true), /^hola de nuevo,/i);
  assert.equal(withReGreetPrefix("hola, soy Nuria", true), "hola, soy Nuria");
});
