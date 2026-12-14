import assert from "node:assert/strict";
import { test } from "node:test";
import {
  extractPatch,
  isAffirmation,
  isFieldRefusal,
  isSuspiciousEmail,
} from "../src/engine.ts";

test("isFieldRefusal detects soft refuse", () => {
  assert.equal(isFieldRefusal("no quiero darlo"), true);
  assert.equal(isFieldRefusal("prefiero no"), true);
  assert.equal(isFieldRefusal("me llamo Ana"), false);
});

test("isSuspiciousEmail catches gmial", () => {
  assert.equal(isSuspiciousEmail("ana@gmial.com"), true);
  assert.equal(isSuspiciousEmail("ana@gmail.com"), false);
});

test("extractPatch grabs email when awaiting email", () => {
  const patch = extractPatch("mi correo es ana@gmail.com", new Date(), "email");
  assert.equal(patch.email, "ana@gmail.com");
  assert.ok(patch.recognized.includes("email"));
});

test("isAffirmation", () => {
  assert.equal(isAffirmation("sí"), true);
  assert.equal(isAffirmation("no"), false);
});
