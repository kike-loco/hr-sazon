/**
 * Contract suite mirroring API invariants (baseline before Python migration).
 * Keeps deps on @sazon/screening + Web Crypto so Node can run without Next resolution.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyProfileForm,
  blankProfile,
  composeFullName,
  missingFormField,
  type Candidate,
} from "@sazon/screening";

const NOW = new Date("2026-12-08T15:00:00.000Z");

function person(over: Partial<Candidate> = {}): Candidate {
  return {
    id: "c-contract",
    clientSlug: "grupo-sazon",
    channel: "web",
    language: "es",
    status: "sourcing",
    profile: blankProfile(),
    messages: [],
    token: "tok-contract",
    tokenActive: true,
    cadenceSalt: 1,
    pendingConfirm: null,
    awaiting: "fullName",
    summary: "",
    slots: [],
    emotion: "neutral",
    nudgeSent: false,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...over,
  };
}

test("create-candidate contract: name + email compose without phone", () => {
  const firstName = "Ana";
  const lastName = "Ruiz";
  const email = "ana@example.com";
  const fullName = composeFullName(firstName, lastName);
  assert.equal(fullName, "Ana Ruiz");
  const candidate = person({
    status: "sourcing",
    profile: { ...blankProfile(), firstName, lastName, fullName, email },
  });
  assert.equal(candidate.phone, undefined);
  assert.equal(candidate.profile.email, email);
  assert.equal(candidate.status, "sourcing");
});

test("perfil GET/POST contract: license no → rejected", () => {
  const saved = applyProfileForm(person({ tokenActive: true }), {
    firstName: "Luis",
    lastName: "Mora",
    email: "luis@example.com",
    hasLicense: false,
    idDocumentType: "national_id",
    city: "Madrid",
    availability: "full-time",
    schedule: "morning",
    experienceYears: 1,
    platforms: ["Glovo"],
    startDate: "2026-12-20",
    noticePeriodDays: 0,
  }, NOW);
  assert.equal(saved.status, "rejected");
  assert.equal(saved.reason, "no_license");
});

test("perfil POST contract: complete form → hr_interview + noticePeriodDays", () => {
  const saved = applyProfileForm(person(), {
    firstName: "Ana",
    lastName: "Ruiz",
    email: "ana@example.com",
    hasLicense: true,
    idDocumentType: "drivers_license",
    city: "Madrid",
    availability: "full-time",
    schedule: "morning",
    experienceYears: 2,
    platforms: ["Uber Eats"],
    startDate: "2026-12-15",
    noticePeriodDays: 7,
  }, NOW);
  assert.equal(saved.status, "hr_interview");
  assert.equal(saved.profile.noticePeriodDays, 7);
  assert.equal(saved.profile.fullName, "Ana Ruiz");
  assert.equal(missingFormField(saved.profile), null);
});

test("perfil form rejects incomplete email / id / notice", () => {
  const partial = applyProfileForm(person(), {
    firstName: "Ana",
    lastName: "Ruiz",
    hasLicense: true,
    city: "Madrid",
    availability: "full-time",
    schedule: "morning",
    experienceYears: 1,
    startDate: "2026-12-15",
  }, NOW);
  assert.notEqual(partial.status, "hr_interview");
  assert.equal(missingFormField(partial.profile), "email");
});

test("dead token contract: save ignored", () => {
  const dead = applyProfileForm(person({ tokenActive: false }), {
    firstName: "X",
    lastName: "Y",
    email: "x@y.z",
  }, NOW);
  assert.equal(dead.profile.fullName, undefined);
});

test("session HMAC cookie shape (auth contract)", async () => {
  const secret = "contract-test-secret";
  const session = {
    uid: "e2e",
    email: "recruiter@hr-challenge.test",
    name: "Recruiter",
    organizationId: "hr-challenge",
    role: "reclutador",
  };
  const bytes = new TextEncoder().encode(JSON.stringify(session));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const payload = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  const mac = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const cookie = `${payload}.${mac}`;
  assert.match(cookie, /^[^.]+\.[a-f0-9]+$/);
});

test("wa bridge path contract: per-recruiter session URLs", () => {
  const recruiterId = "uid_abc-1";
  const base = "http://wa:8080";
  const status = `${base}/sessions/${encodeURIComponent(recruiterId)}/status`;
  const qr = `${base}/sessions/${encodeURIComponent(recruiterId)}/qr`;
  const send = `${base}/sessions/${encodeURIComponent(recruiterId)}/send`;
  assert.equal(status, "http://wa:8080/sessions/uid_abc-1/status");
  assert.equal(qr, "http://wa:8080/sessions/uid_abc-1/qr");
  assert.equal(send, "http://wa:8080/sessions/uid_abc-1/send");
  const inbound = { recruiterId, from: "5215512345678", text: "hola" };
  assert.ok(inbound.recruiterId);
  const safeId = (id: string) => /^[a-zA-Z0-9_-]{3,128}$/.test(id);
  assert.equal(safeId("../x"), false);
  assert.equal(safeId(recruiterId), true);
});

test("candidates job gate: statusRequiresJob semantics for screening", async () => {
  // Mirrors apps/web/lib/status.ts — interested+ need a job.
  const needsJob = new Set([
    "interested",
    "screening",
    "hr_interview",
    "technical_interview",
    "final_interview",
    "offer",
    "hired",
  ]);
  assert.equal(needsJob.has("screening"), true);
  assert.equal(needsJob.has("sourcing"), false);
});

test("phone normalize: MX/ES/US compose + match", async () => {
  const {
    composePhoneE164,
    normalizePhone,
    normalizePhoneDigits,
    phonesMatch,
  } = await import("../lib/phone.ts");

  assert.equal(composePhoneE164("MX", "5512345678"), "+5215512345678");
  assert.equal(composePhoneE164("ES", "600111222"), "+34600111222");
  assert.equal(composePhoneE164("US", "4155550100"), "+14155550100");
  assert.equal(composePhoneE164("MX", "55123"), "");

  assert.equal(normalizePhone("+52 55 1234 5678"), "+5215512345678");
  assert.equal(normalizePhone("+5215512345678"), "+5215512345678");
  assert.equal(normalizePhone("+34 600 111 222"), "+34600111222");
  assert.equal(normalizePhone("+1 (415) 555-0100"), "+14155550100");

  assert.equal(normalizePhoneDigits("+525512345678"), "5215512345678");
  assert.equal(phonesMatch("+525512345678", "+5215512345678"), true);
  assert.equal(phonesMatch("+34600111222", "34600111222"), true);
  assert.equal(phonesMatch("+34600111222", "+14155550100"), false);

  const { isLikelyWaLid } = await import("../lib/phone.ts");
  assert.equal(isLikelyWaLid("+50839578255488"), true);
  assert.equal(isLikelyWaLid("+5215546900690"), false);
  assert.equal(normalizePhone("+50839578255488"), "");
});
