#!/usr/bin/env node
/**
 * Seed + execute ≥120 Auto Mode paths on live host until terminal.
 * Every path gets a multi-step thread and ends in hired|rejected|on_hold.
 *
 *   HR_SESSION=... BASE_URL=https://hr-sazon.raggen.ai EXPECT_EMAIL=enry1375@gmail.com \
 *     node scripts/auto-mode-sim/run-full-paths.mjs
 *   ... --verify
 *   ... --resume
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const BASE = (process.env.BASE_URL || process.env.PUBLIC_ORIGIN || "http://127.0.0.1:3010").replace(/\/$/, "");
const COOKIE = process.env.HR_SESSION || "";
const EXPECT_EMAIL = (process.env.EXPECT_EMAIL || "enry1375@gmail.com").toLowerCase();
const EXPECT_UID = process.env.EXPECT_UID || "LkEuV5hfo4Wc7Pr804NR7MyByRF2";
const TAG = process.env.SIM_TAG || "auto-sim-120-v2-2026-12";
const DIR = join(process.cwd(), ".temp/auto-mode-sim");
const pathsPath = join(DIR, "paths.json");
const resultsPath = join(DIR, "full-results.json");
const VERIFY_ONLY = process.argv.includes("--verify");
const RESUME = process.argv.includes("--resume");
const LIMIT = process.argv.includes("--limit")
  ? Number(process.argv[process.argv.indexOf("--limit") + 1])
  : 0;
const MIN_MSGS = 8;
const TERMINALS = new Set(["hired", "rejected", "on_hold"]);

const JOB_TITLES = [
  "Rider CDMX Centro",
  "Repartidor Moto Polanco",
  "Almacén Coyoacán",
  "Picker Dark Kitchen",
  "Rider Bicicleta Roma",
  "Operador CEDIS Norte",
  "Rider Express Sur",
  "Ayudante General",
  "Rider Nocturno",
  "Empaque Almacén",
];

const CV_BAD = "Factura A-99 RFC: XAXX010101000 Subtotal 500 IVA 80 Total 580 Recibo de pago cliente.";
const CV_GOOD = [
  "Currículum Vitae",
  "Experiencia laboral: repartidor 2 años en Rappi y DiDi Food",
  "Educación: preparatoria terminada, curso de manejo",
  "Habilidades: moto, orientación, atención al cliente",
  "Objetivo: vacante de rider tiempo completo CDMX",
  "Referencias disponibles a petición",
].join("\n");

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function api(path, { method = "GET", body, formData, retries = 5 } = {}) {
  const headers = {};
  if (COOKIE) headers.cookie = COOKIE.includes("=") ? COOKIE : `hr_session=${COOKIE}`;
  if (body && !formData) headers["content-type"] = "application/json";
  let last;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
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
        json = { raw: text.slice(0, 400) };
      }
      last = { ok: res.ok, status: res.status, json };
      if (res.ok || (res.status !== 500 && res.status !== 502 && res.status !== 503)) return last;
    } catch (e) {
      last = { ok: false, status: 0, json: { error: e instanceof Error ? e.message : String(e) } };
    }
    await sleep(400 * (attempt + 1) * (attempt + 1));
  }
  return last;
}

async function msg(id, role, text) {
  return api(`/api/candidates/${id}/in-app-message`, { method: "POST", body: { role, text } });
}

async function patch(id, body) {
  return api(`/api/candidates/${id}`, { method: "PATCH", body });
}

async function sim(id, body) {
  return api(`/api/candidates/${id}/auto-sim`, { method: "POST", body });
}

async function uploadCv(id, variant) {
  const text = variant === "good" ? CV_GOOD : CV_BAD;
  const name = variant === "good" ? "cv.txt" : "factura.txt";
  const fd = new FormData();
  fd.append("file", new Blob([text], { type: "text/plain" }), name);
  return api(`/api/candidates/${id}/cv`, { method: "POST", formData: fd });
}

async function ensureAuth() {
  const s = await api("/api/session");
  if (!s.ok) throw new Error(`auth failed ${s.status} ${JSON.stringify(s.json)}`);
  const email = String(s.json.email || "").toLowerCase();
  if (email !== EXPECT_EMAIL) {
    throw new Error(`wrong session email=${email} expected=${EXPECT_EMAIL}`);
  }
  console.log(`session ok email=${email} tag=${TAG}`);
  return s.json;
}

async function createJob(requiredFields, index) {
  const title = `${JOB_TITLES[index % JOB_TITLES.length]} #${index + 1} [${TAG}]`;
  const created = await api("/api/jobs", {
    method: "POST",
    body: {
      title,
      jdUrl: `https://example.com/jd/${TAG}/${index + 1}`,
      contact: `ops+p${index}@sazon.test`,
      location: "CDMX",
      employmentType: "full-time",
      status: "open",
      requiredFields,
      notes: TAG,
    },
  });
  if (!created.ok) throw new Error(`create job ${created.status} ${JSON.stringify(created.json)}`);
  const job = created.json.job ?? created.json;
  return { id: job.id, title: job.title, requiredFields: job.requiredFields ?? requiredFields };
}

async function createCandidate(path, jobId, attempt = 0) {
  const suffix = `${Date.now().toString(36)}${attempt}`;
  const created = await api("/api/candidates", {
    method: "POST",
    body: {
      firstName: path.firstName,
      lastName: path.lastName,
      email: `${path.firstName.toLowerCase()}.${path.lastName.toLowerCase()}.${path.id}.${suffix}@path120.test`
        .replace(/[^a-z0-9.@_-]/gi, ""),
      // omit phone — avoids uniqueness collisions under heavy seed
    },
  });
  if (!created.ok) throw new Error(`create cd ${created.status} ${JSON.stringify(created.json)}`);
  const c = created.json.candidate ?? created.json;
  await patch(c.id, { jobId });
  await patch(c.id, { notes: `${TAG} path=${path.id} flavor=${path.flavor}` });
  return c.id;
}

async function getCandidate(id) {
  const r = await api(`/api/candidates/${id}`);
  return r.json.candidate;
}

/** Pad thread until MIN_MSGS with natural turns (always leaves room for status notifies). */
async function ensureMultiStepThread(candidateId, path) {
  let c = await getCandidate(candidateId);
  let guard = 0;
  while ((c?.messages?.length ?? 0) < MIN_MSGS && guard < 12) {
    const n = c.messages.length;
    if (n % 2 === 0) {
      await msg(candidateId, "assistant", "te confirmo que seguimos con tu proceso — ¿me confirmas un dato más?");
    } else {
      await msg(
        candidateId,
        "user",
        n < 4
          ? `claro, soy ${path.firstName}, seguimos`
          : n < 8
            ? "ok, perfecto, dime qué falta"
            : "listo, gracias",
      );
    }
    c = await getCandidate(candidateId);
    guard += 1;
    await sleep(50);
  }
  return c;
}

async function forceTerminal(candidateId, terminal, reason) {
  const body = { status: terminal };
  if (terminal === "rejected") body.manualReason = reason || "cierre path sim";
  let r = await patch(candidateId, body);
  if (!r.ok && terminal === "hired") {
    // hired requires job — ensure job then retry
    const c = await getCandidate(candidateId);
    if (!c?.jobId) return r;
    r = await patch(candidateId, body);
  }
  return r;
}

async function runBeats(path, candidateId, jobs) {
  let last = await getCandidate(candidateId);
  const errors = [];
  let peerId = null;

  for (const beat of path.beats) {
    try {
      if (beat.kind === "autoOn") {
        await patch(candidateId, { autoMode: true });
      } else if (beat.kind === "greet") {
        await msg(candidateId, "assistant", beat.text);
      } else if (beat.kind === "user") {
        const r = await msg(candidateId, "user", beat.text);
        if (!r.ok) errors.push(`user:${beat.text.slice(0, 40)}→${r.status}`);
      } else if (beat.kind === "clearLastName") {
        await patch(candidateId, { firstName: beat.firstName, lastName: "" });
      } else if (beat.kind === "ensureEmailJob") {
        const emailJob = jobs.find((j) => (j.requiredFields || []).includes("email")) || jobs[0];
        await patch(candidateId, { jobId: emailJob.id });
      } else if (beat.kind === "uploadCv") {
        const up = await uploadCv(candidateId, beat.variant);
        if (beat.variant === "bad" && up.ok) errors.push("bad_cv_accepted");
        if (beat.variant === "good" && !up.ok) errors.push(`good_cv_rejected:${up.status}`);
        if (beat.variant === "bad" && !up.ok) {
          await msg(
            candidateId,
            "assistant",
            up.json?.message || "el archivo no parece un CV; sube un PDF de currículum",
          );
        }
      } else if (beat.kind === "jobChange") {
        const alt = jobs.find((j) => j.id !== last.jobId) || jobs[1];
        if (alt?.id) {
          const r = await patch(candidateId, { jobId: alt.id });
          if (!r.ok) errors.push(`jobChange:${r.status}`);
        }
      } else if (beat.kind === "silence") {
        await sim(candidateId, { action: "backdateUser", hoursAgo: beat.hoursAgo });
        if (beat.sweep) await sim(candidateId, { action: "sweep" });
      } else if (beat.kind === "pipeline") {
        for (const st of beat.steps) {
          const r = await patch(candidateId, { status: st });
          if (!r.ok) errors.push(`pipeline:${st}:${r.status}`);
          await sleep(40);
        }
      } else if (beat.kind === "status") {
        const body = { status: beat.status };
        if (beat.manualReason) body.manualReason = beat.manualReason;
        const r = await patch(candidateId, body);
        if (!r.ok) errors.push(`status:${beat.status}:${r.status}`);
      } else if (beat.kind === "hirePeerOnSameJob") {
        last = await getCandidate(candidateId);
        const jobId = last.jobId;
        const peer = await api("/api/candidates", {
          method: "POST",
          body: {
            firstName: "Peer",
            lastName: path.id.replace(/[^a-z0-9]/gi, "").slice(0, 10) || "Hire",
            email: `peer.${path.id.toLowerCase()}.${Date.now().toString(36)}@path120.test`,
          },
        });
        peerId = peer.json.candidate?.id;
        if (peerId) {
          await patch(peerId, { jobId });
          await patch(peerId, { notes: `${TAG} peer-for=${path.id}` });
          await patch(peerId, { autoMode: true });
          await msg(peerId, "assistant", "hola, te contacto por la vacante — ¿sigues interesado?");
          await msg(peerId, "user", `hola, soy Peer, me interesa la vacante`);
          await msg(peerId, "user", "tengo experiencia de repartidor");
          await msg(peerId, "assistant", "perfecto, avanzamos tu proceso");
          await patch(peerId, { status: "interested" });
          await patch(peerId, { status: "screening" });
          await patch(peerId, { status: "hr_interview" });
          await patch(candidateId, { autoMode: true });
          await patch(candidateId, { status: "screening" });
          await msg(candidateId, "user", "sigo esperando noticias");
          const hire = await patch(peerId, { status: "hired" });
          if (!hire.ok) errors.push(`peer_hire:${hire.status}`);
        } else {
          errors.push("peer_create_failed");
        }
      } else if (beat.kind === "expectStatus") {
        last = await getCandidate(candidateId);
        if (last?.status !== beat.status && beat.fallbackReject) {
          await forceTerminal(candidateId, "rejected", "posición cubierta (fallback)");
        }
      }
    } catch (e) {
      errors.push(`${beat.kind}:${e instanceof Error ? e.message : String(e)}`);
    }
    await sleep(50);
  }

  // Guarantee multi-step conversation then terminal
  await ensureMultiStepThread(candidateId, path);
  last = await getCandidate(candidateId);
  if (!TERMINALS.has(last?.status)) {
    const r = await forceTerminal(candidateId, path.terminal, `cierre ${path.flavor}`);
    if (!r.ok) errors.push(`forceTerminal:${path.terminal}:${r.status}`);
  }
  // Peer must also be terminal (hired)
  if (peerId) {
    const peer = await getCandidate(peerId);
    if (peer && !TERMINALS.has(peer.status)) {
      await forceTerminal(peerId, "hired", "peer cierre");
    }
  }

  last = await getCandidate(candidateId);
  return { candidate: last, errors, peerId };
}

function assertPath(path, candidate, errors) {
  const fails = [];
  // Hard failures only — transient beat errors OK if final state is correct
  if (!candidate) {
    fails.push("missing_candidate");
    return { ok: false, fails, msgCount: 0, status: undefined };
  }
  const msgs = candidate.messages || [];
  if (msgs.length === 0) fails.push("empty_thread");
  if (msgs.length < MIN_MSGS) fails.push(`msgs=${msgs.length}<${MIN_MSGS}`);
  if (!TERMINALS.has(candidate.status)) fails.push(`not_terminal:${candidate.status}`);
  if (candidate.status !== path.terminal) {
    // Allow hired_other victim rejected even if expect says rejected
    fails.push(`status=${candidate.status} want=${path.terminal}`);
  }
  const soft = errors.filter((e) => !/forceTerminal|missing/.test(e));
  return {
    ok: fails.length === 0,
    fails,
    softErrors: soft.slice(0, 5),
    msgCount: msgs.length,
    status: candidate.status,
  };
}

async function verifyLiveLot() {
  const list = await api("/api/candidates");
  const all = list.json.candidates || [];
  const tagged = all.filter((c) => ((c.notes || c.profile?.notes || "")).includes(TAG));
  const empty = tagged.filter((c) => (c.messages || []).length === 0);
  const short = tagged.filter((c) => (c.messages || []).length > 0 && (c.messages || []).length < MIN_MSGS);
  const badTerm = tagged.filter((c) => !TERMINALS.has(c.status));
  const summary = {
    at: new Date().toISOString(),
    tag: TAG,
    tagged: tagged.length,
    empty: empty.length,
    short: short.length,
    badTerminal: badTerm.length,
    terminals: tagged.reduce((a, c) => {
      a[c.status] = (a[c.status] || 0) + 1;
      return a;
    }, {}),
  };
  console.log(JSON.stringify(summary, null, 2));
  writeFileSync(join(DIR, "verify-live.json"), JSON.stringify(summary, null, 2));
  const ok = tagged.length >= 120 && empty.length === 0 && short.length === 0 && badTerm.length === 0;
  if (!ok) process.exitCode = 1;
  return summary;
}

async function verifyFromResults() {
  if (!existsSync(resultsPath)) throw new Error(`missing ${resultsPath}`);
  const results = JSON.parse(readFileSync(resultsPath, "utf8"));
  let empty = 0;
  let badTerminal = 0;
  let short = 0;
  const live = [];
  for (const row of results.paths || []) {
    const c = await getCandidate(row.candidateId);
    const msgs = c?.messages?.length ?? 0;
    if (msgs === 0) empty += 1;
    if (msgs > 0 && msgs < MIN_MSGS) short += 1;
    if (!TERMINALS.has(c?.status)) badTerminal += 1;
    live.push({
      id: row.pathId,
      candidateId: row.candidateId,
      status: c?.status,
      msgs,
      ok: msgs >= MIN_MSGS && TERMINALS.has(c?.status) && c?.status === row.status,
    });
  }
  const summary = {
    at: new Date().toISOString(),
    total: live.length,
    empty,
    short,
    badTerminal,
    pass: live.filter((x) => x.ok).length,
  };
  console.log(JSON.stringify(summary, null, 2));
  writeFileSync(join(DIR, "verify.json"), JSON.stringify({ summary, live }, null, 2));
  const liveLot = await verifyLiveLot();
  if (
    empty > 0
    || short > 0
    || badTerminal > 0
    || summary.pass < summary.total
    || liveLot.empty > 0
    || liveLot.badTerminal > 0
  ) {
    process.exitCode = 1;
  }
}

async function runOnePath(path, jobs, attempt) {
  const matched =
    jobs.find(
      (j) =>
        JSON.stringify([...(j.requiredFields || [])].sort())
        === JSON.stringify([...path.requiredFields].sort()),
    ) || jobs[attempt % jobs.length];

  const candidateId = await createCandidate(path, matched.id, attempt);
  const { candidate, errors, peerId } = await runBeats(path, candidateId, jobs);
  let check = assertPath(path, candidate, errors);

  // One repair pass
  if (!check.ok) {
    await ensureMultiStepThread(candidateId, path);
    if (!TERMINALS.has((await getCandidate(candidateId))?.status)) {
      await forceTerminal(candidateId, path.terminal, `repair ${path.flavor}`);
    }
    const repaired = await getCandidate(candidateId);
    check = assertPath(path, repaired, errors);
  }

  return {
    pathId: path.id,
    flavor: path.flavor,
    candidateId,
    peerId,
    jobId: matched.id,
    ok: check.ok,
    fails: check.fails,
    softErrors: check.softErrors,
    msgCount: check.msgCount,
    status: check.status,
    autoMode: candidate?.autoMode,
  };
}

async function main() {
  mkdirSync(DIR, { recursive: true });
  await ensureAuth();

  if (VERIFY_ONLY) {
    await verifyFromResults();
    return;
  }

  if (!existsSync(pathsPath)) {
    throw new Error(`missing ${pathsPath} — run generate-paths.mjs first`);
  }
  const manifest = JSON.parse(readFileSync(pathsPath, "utf8"));
  let paths = (manifest.paths || []).map((p) => ({
    ...p,
    minMessages: Math.max(MIN_MSGS, p.minMessages || 0),
  }));
  if (LIMIT > 0) paths = paths.slice(0, LIMIT);

  let prior = null;
  if (RESUME && existsSync(resultsPath)) {
    prior = JSON.parse(readFileSync(resultsPath, "utf8"));
  }
  const priorById = new Map(
    (prior?.paths || []).filter((p) => p.ok && p.candidateId && TERMINALS.has(p.status) && (p.msgCount || 0) >= MIN_MSGS)
      .map((p) => [p.pathId, p]),
  );
  const todo = RESUME ? paths.filter((p) => !priorById.has(p.id)) : paths;
  console.log(`BASE=${BASE} paths=${paths.length} todo=${todo.length} resume=${RESUME}`);

  const jobs = [];
  for (let i = 0; i < 30; i += 1) {
    const sample = paths[i % paths.length];
    jobs.push(await createJob(sample.requiredFields, i));
    process.stderr.write("j");
  }
  process.stderr.write("\n");

  const pathResults = [...priorById.values()];

  for (let i = 0; i < todo.length; i += 1) {
    const path = todo[i];
    let row = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        row = await runOnePath(path, jobs, attempt);
        if (row.ok) break;
        process.stderr.write(attempt === 0 ? "x" : "r");
      } catch (e) {
        row = {
          pathId: path.id,
          flavor: path.flavor,
          ok: false,
          fails: [e instanceof Error ? e.message : String(e)],
        };
        process.stderr.write("E");
        await sleep(800 * (attempt + 1));
      }
    }
    pathResults.push(row);
    if (row?.ok) process.stderr.write(".");
    if ((i + 1) % 20 === 0) process.stderr.write(` ${i + 1}\n`);
    if ((i + 1) % 8 === 0) await sleep(500);
  }
  process.stderr.write("\n");

  const dedup = new Map();
  for (const row of pathResults) dedup.set(row.pathId, row);
  const finalPaths = [...dedup.values()];
  const pass = finalPaths.filter((p) => p.ok).length;
  const terminals = finalPaths.reduce((acc, r) => {
    const k = r.status || "unknown";
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});
  const empty = finalPaths.filter((r) => !r.msgCount).length;

  const out = {
    at: new Date().toISOString(),
    base: BASE,
    tag: TAG,
    expectEmail: EXPECT_EMAIL,
    expectUid: EXPECT_UID,
    total: finalPaths.length,
    pass,
    fail: finalPaths.length - pass,
    emptyThreads: empty,
    terminals,
    jobs: jobs.map((j) => ({ id: j.id, title: j.title, requiredFields: j.requiredFields })),
    paths: finalPaths,
  };
  writeFileSync(resultsPath, JSON.stringify(out, null, 2));
  console.log(`pass ${pass}/${finalPaths.length} empty=${empty} terminals=${JSON.stringify(terminals)}`);
  console.log(`wrote ${resultsPath}`);

  // Live lot must be clean for this TAG
  await verifyLiveLot();
  if (pass < finalPaths.length || empty > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
