#!/usr/bin/env node
/**
 * Run Auto Mode scenarios against seeded candidates (in-app, no WA).
 * Requires .temp/auto-mode-sim/seed.json and HR_SESSION.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const BASE = (process.env.BASE_URL || process.env.PUBLIC_ORIGIN || "http://127.0.0.1:3010").replace(/\/$/, "");
const COOKIE = process.env.HR_SESSION || "";
const DIR = join(process.cwd(), ".temp/auto-mode-sim");
const seedPath = join(DIR, "seed.json");

async function api(path, { method = "GET", body, formData } = {}) {
  const headers = {};
  if (COOKIE) headers.cookie = COOKIE.includes("=") ? COOKIE : `hr_session=${COOKIE}`;
  if (body && !formData) headers["content-type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: formData ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 300) };
  }
  return { ok: res.ok, status: res.status, json };
}

async function msg(id, role, text) {
  return api(`/api/candidates/${id}/in-app-message`, {
    method: "POST",
    body: { role, text },
  });
}

async function patch(id, body) {
  return api(`/api/candidates/${id}`, { method: "PATCH", body });
}

async function sim(id, body) {
  return api(`/api/candidates/${id}/auto-sim`, { method: "POST", body });
}

function assert(cond, label) {
  if (!cond) throw new Error(`ASSERT ${label}`);
}

async function main() {
  if (!existsSync(seedPath)) throw new Error(`missing ${seedPath} — run seed-prod.mjs first`);
  const seed = JSON.parse(readFileSync(seedPath, "utf8"));
  mkdirSync(DIR, { recursive: true });
  const results = [];

  const [happy, refuse, silence, jobChangeA, hiredA, hiredB, typo, pdfCand] = seed.candidates;

  // --- Happy path ---
  {
    const id = happy.id;
    await patch(id, { autoMode: true });
    await msg(id, "assistant", "hola, soy Nuria de Grupo Sazón — te escribo por la vacante de rider");
    await msg(id, "user", "hola");
    await msg(id, "user", `me llamo ${happy.name}`);
    await msg(id, "user", "tengo licencia");
    await msg(id, "user", "estoy en cdmx");
    const moved = await patch(id, { status: "hr_interview" });
    const thread = moved.json.candidate?.messages ?? [];
    const hasStatus = thread.some((m) => /entrevista|HR|screening|interesado/i.test(m.body));
    results.push({ scenario: "happy", id, ok: Boolean(moved.ok && hasStatus), detail: `msgs=${thread.length}` });
  }

  // --- Refuse ---
  {
    const id = refuse.id;
    // Keep firstName only so lastName is the missing required field.
    const first = refuse.name.split(" ")[0] || "Luis";
    await patch(id, { firstName: first, lastName: "" });
    await patch(id, { autoMode: true });
    await patch(id, { status: "screening" });
    await msg(id, "assistant", "hola, para la vacante necesito tu apellido");
    await msg(id, "user", "no quiero darlo");
    const r2 = await msg(id, "user", "prefiero no");
    const bodies = (r2.json.candidate?.messages ?? []).map((m) => m.body.toLowerCase());
    const attempts = r2.json.candidate?.profile?.attempts?.lastName ?? 0;
    const ok = attempts >= 2
      && bodies.some((b) => /necesito|apellido|avanzar/.test(b))
      && bodies.some((b) => /entiendo|pendiente/.test(b));
    results.push({
      scenario: "refuse",
      id,
      ok,
      detail: `attempts=${attempts} | ${bodies.slice(-6).join(" | ")}`,
    });
  }

  // --- Silence 2h + 5h ---
  {
    const id = silence.id;
    await patch(id, { autoMode: true });
    await msg(id, "assistant", "¿me pasas tu nombre?");
    await msg(id, "user", "luego te escribo");
    await sim(id, { action: "backdateUser", hoursAgo: 2.1 });
    const s1 = await sim(id, { action: "sweep" });
    await sim(id, { action: "backdateUser", hoursAgo: 5.1 });
    // reset retry to 1 so 5h path fires
    const mid = s1.json.candidate;
    assert(mid, "silence mid candidate");
    const s2 = await sim(id, { action: "sweep" });
    const c = s2.json.candidate;
    const nudges = (c?.messages ?? []).filter((m) => /sigues|modo auto/i.test(m.body)).length;
    results.push({
      scenario: "silence",
      id,
      ok: nudges >= 1 && c?.autoMode === false,
      detail: `nudges~${nudges} auto=${c?.autoMode} retries=${c?.autoRetryCount}`,
    });
  }

  // --- Job change ---
  {
    const id = jobChangeA.id;
    const otherJob = seed.jobs.find((j) => j.id !== jobChangeA.jobId) ?? seed.jobs[1];
    await patch(id, { autoMode: true });
    await msg(id, "assistant", "hola por la vacante actual");
    const r = await patch(id, { jobId: otherJob.id });
    const ok = (r.json.candidate?.messages ?? []).some((m) => /cambio|vacante|datos nuevos/i.test(m.body));
    results.push({ scenario: "job_change", id, ok, detail: otherJob.title });
  }

  // --- Hired other ---
  {
    const sharedJob = hiredA.jobId;
    await patch(hiredA.id, { jobId: sharedJob });
    await patch(hiredA.id, { autoMode: true });
    await patch(hiredA.id, { status: "screening" });
    await patch(hiredB.id, { jobId: sharedJob });
    await patch(hiredB.id, { autoMode: true });
    await patch(hiredB.id, { status: "screening" });
    await patch(hiredA.id, { status: "hired" });
    const b = await api(`/api/candidates/${hiredB.id}`);
    const c = b.json.candidate;
    const ok =
      c?.autoMode === false
      && c?.status === "rejected"
      && (c.messages ?? []).some((m) => /no está disponible|hired|posición/i.test(m.body));
    results.push({
      scenario: "hired_other",
      id: hiredB.id,
      ok,
      detail: `status=${c?.status} auto=${c?.autoMode} msgs=${(c?.messages ?? []).length}`,
    });
  }

  // --- Typo email ---
  {
    const id = typo.id;
    const emailJob = seed.jobs.find((j) => (j.requiredFields || []).includes("email")) ?? seed.jobs[2];
    await patch(id, { jobId: emailJob.id });
    await patch(id, { autoMode: true });
    await patch(id, { status: "screening" });
    await msg(id, "user", "mi correo es persona@gmial.com");
    const get = await api(`/api/candidates/${id}`);
    const c = get.json.candidate;
    const pendingOk = c?.pendingSensitiveConfirm?.value === "persona@gmial.com";
    const notSaved = c?.profile?.email !== "persona@gmial.com";
    const asked = (c?.messages ?? []).some((m) => /confirmas|gmial/i.test(m.body));
    const ok = Boolean(pendingOk && notSaved && asked);
    results.push({
      scenario: "typo_email",
      id,
      ok,
      detail: JSON.stringify({
        pending: c?.pendingSensitiveConfirm,
        email: c?.profile?.email,
        lastMsgs: (c?.messages ?? []).slice(-3).map((m) => m.body),
      }),
    });
  }

  // --- PDF bad ---
  {
    const id = pdfCand.id;
    await patch(id, { autoMode: true });
    const invoice = Buffer.from(
      "Factura A-99 RFC: XAXX010101000 Subtotal 500 IVA 80 Total 580 Recibo de pago cliente.",
      "utf8",
    );
    const fd = new FormData();
    fd.append("file", new Blob([invoice], { type: "text/plain" }), "factura.txt");
    const up = await api(`/api/candidates/${id}/cv`, { method: "POST", formData: fd });
    results.push({
      scenario: "pdf_bad",
      id,
      ok: !up.ok && up.json?.error === "content",
      detail: JSON.stringify(up.json),
    });
  }

  writeFileSync(join(DIR, "scenarios.json"), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
  console.log(results.map((r) => `${r.ok ? "PASS" : "FAIL"} ${r.scenario} ${r.id} — ${r.detail}`).join("\n"));
  if (results.some((r) => !r.ok)) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
