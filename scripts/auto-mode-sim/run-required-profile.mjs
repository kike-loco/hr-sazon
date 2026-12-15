#!/usr/bin/env node
/**
 * Full Auto Mode path with progressive required ficha fields.
 * RC marks one new required field per stage; CD answers; Auto asks/collects.
 * Final RC moves → hired when all four fields are covered.
 *
 *   HR_SESSION=... BASE_URL=https://hr-sazon.raggen.ai \
 *     node scripts/auto-mode-sim/run-required-profile.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = (process.env.BASE_URL || process.env.PUBLIC_ORIGIN || "http://127.0.0.1:3010").replace(/\/$/, "");
const COOKIE = process.env.HR_SESSION || "";
const EXPECT_EMAIL = (process.env.EXPECT_EMAIL || "enry1375@gmail.com").toLowerCase();
const DIR = join(process.cwd(), ".temp/auto-mode-sim");

const STAGES = [
  {
    mark: "pronouns",
    clear: { pronouns: null },
    cd: "mis pronombres son ella",
    nextStatus: "screening",
    expectAsk: /pronombres/i,
  },
  {
    mark: "gender",
    clear: { gender: null },
    cd: "soy mujer",
    nextStatus: "hr_interview",
    expectAsk: /género|genero/i,
  },
  {
    mark: "salaryExpectation",
    clear: { salaryExpectation: null },
    cd: "mi expectativa salarial es 22000",
    nextStatus: "technical_interview",
    expectAsk: /expectativa/i,
  },
  {
    mark: "salaryCurrency",
    clear: { salaryCurrency: null },
    cd: "en MXN",
    nextStatus: "final_interview",
    expectAsk: /moneda/i,
  },
];

const FINAL_MOVES = ["offer", "hired"];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function api(path, { method = "GET", body } = {}) {
  const headers = {};
  if (COOKIE) headers.cookie = COOKIE.includes("=") ? COOKIE : `hr_session=${COOKIE}`;
  if (body) headers["content-type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 400) };
  }
  return { ok: res.ok, status: res.status, json };
}

function lastAssistant(candidate) {
  const msgs = candidate?.messages ?? [];
  for (let i = msgs.length - 1; i >= 0; i -= 1) {
    if (msgs[i]?.role === "assistant" && !msgs[i]?.revoked) return msgs[i].body ?? "";
  }
  return "";
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function getCandidate(id) {
  const res = await api(`/api/candidates/${id}`);
  assert(res.ok, `get ${id}: ${res.status}`);
  return res.json.candidate;
}

async function main() {
  mkdirSync(DIR, { recursive: true });
  if (!COOKIE) {
    console.error("HR_SESSION required");
    process.exit(1);
  }
  const session = await api("/api/session");
  assert(session.ok, `session ${session.status}`);
  assert(
    String(session.json.email || "").toLowerCase() === EXPECT_EMAIL,
    `expected ${EXPECT_EMAIL}, got ${session.json.email}`,
  );

  const jobs = await api("/api/jobs");
  assert(jobs.ok, "jobs");
  const list = jobs.json.jobs ?? jobs.json ?? [];
  const job = list.find((j) => j.status === "open" || !j.status) ?? list[0];
  assert(job?.id, "need a job");

  const created = await api("/api/candidates", {
    method: "POST",
    body: {
      firstName: "Auto",
      lastName: `Req${Date.now().toString(36)}`,
      email: `auto-req-${Date.now()}@example.com`,
      phone: `+5255${String(Date.now()).slice(-8)}`,
    },
  });
  assert(created.ok && created.json?.candidate?.id, `create: ${created.status} ${JSON.stringify(created.json).slice(0, 200)}`);
  let candidate = created.json.candidate;
  const id = candidate.id;
  console.log("candidate", id);

  let patch = await api(`/api/candidates/${id}`, {
    method: "PATCH",
    body: { jobId: job.id, autoMode: true },
  });
  assert(patch.ok, `job+auto: ${JSON.stringify(patch.json)}`);
  candidate = patch.json.candidate;

  patch = await api(`/api/candidates/${id}`, { method: "PATCH", body: { status: "interested" } });
  assert(patch.ok, `to interested: ${JSON.stringify(patch.json)}`);
  candidate = patch.json.candidate;

  const required = [];
  const log = [];

  for (const stage of STAGES) {
    required.push(stage.mark);
    const body = {
      firstName: candidate.profile?.firstName || "Auto",
      lastName: candidate.profile?.lastName || "Req",
      requiredProfileFields: [...required],
      ...stage.clear,
    };
    // Keep already-collected values for prior fields
    if (candidate.profile?.pronouns && stage.mark !== "pronouns") body.pronouns = candidate.profile.pronouns;
    if (candidate.profile?.gender && stage.mark !== "gender") body.gender = candidate.profile.gender;
    if (candidate.profile?.salaryExpectation != null && stage.mark !== "salaryExpectation") {
      body.salaryExpectation = candidate.profile.salaryExpectation;
    }
    if (candidate.profile?.salaryCurrency && stage.mark !== "salaryCurrency") {
      body.salaryCurrency = candidate.profile.salaryCurrency;
    }

    patch = await api(`/api/candidates/${id}`, { method: "PATCH", body });
    assert(patch.ok, `mark ${stage.mark}: ${JSON.stringify(patch.json)}`);
    candidate = patch.json.candidate;
    const ask = lastAssistant(candidate);
    assert(stage.expectAsk.test(ask), `auto ask for ${stage.mark}: ${ask}`);
    log.push({ event: "asked", field: stage.mark, ask });

    // Forward move must fail while missing
    const blocked = await api(`/api/candidates/${id}`, {
      method: "PATCH",
      body: { status: stage.nextStatus },
    });
    assert(!blocked.ok && blocked.json?.error === "required_fields", `expected block before ${stage.nextStatus}, got ${JSON.stringify(blocked.json)}`);
    log.push({ event: "blocked", nextStatus: stage.nextStatus, missing: blocked.json.missing });

    const cd = await api(`/api/candidates/${id}/in-app-message`, {
      method: "POST",
      body: { role: "user", text: stage.cd },
    });
    assert(cd.ok, `cd ${stage.mark}: ${JSON.stringify(cd.json).slice(0, 200)}`);
    await sleep(300);
    candidate = await getCandidate(id);
    log.push({
      event: "answered",
      field: stage.mark,
      cd: stage.cd,
      profile: {
        pronouns: candidate.profile?.pronouns,
        gender: candidate.profile?.gender,
        salaryExpectation: candidate.profile?.salaryExpectation,
        salaryCurrency: candidate.profile?.salaryCurrency,
      },
      lastAssistant: lastAssistant(candidate),
    });

    patch = await api(`/api/candidates/${id}`, {
      method: "PATCH",
      body: { status: stage.nextStatus },
    });
    assert(patch.ok, `move ${stage.nextStatus}: ${JSON.stringify(patch.json)}`);
    candidate = patch.json.candidate;
    assert(candidate.status === stage.nextStatus, `status ${candidate.status}`);
    log.push({ event: "moved", status: stage.nextStatus });
    console.log("ok", stage.mark, "→", stage.nextStatus);
  }

  for (const status of FINAL_MOVES) {
    patch = await api(`/api/candidates/${id}`, { method: "PATCH", body: { status } });
    assert(patch.ok, `final ${status}: ${JSON.stringify(patch.json)}`);
    candidate = patch.json.candidate;
    assert(candidate.status === status, `status ${candidate.status}`);
    log.push({ event: "moved", status });
    console.log("ok →", status);
  }

  assert(candidate.status === "hired", `expected hired, got ${candidate.status}`);
  const out = join(DIR, "required-profile-result.json");
  writeFileSync(out, JSON.stringify({ base: BASE, candidateId: id, log, candidate }, null, 2));
  console.log("OK hired", id, "→", out);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
