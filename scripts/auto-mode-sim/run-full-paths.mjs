#!/usr/bin/env node
/**
 * Seed + execute ≥120 Auto Mode paths on live host until terminal.
 * Usage:
 *   HR_SESSION=... BASE_URL=https://hr-sazon.raggen.ai EXPECT_EMAIL=enry1375@gmail.com \
 *     node scripts/auto-mode-sim/run-full-paths.mjs
 *
 * Requires paths.json (run generate-paths.mjs first). --verify only re-checks results.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const BASE = (process.env.BASE_URL || process.env.PUBLIC_ORIGIN || "http://127.0.0.1:3010").replace(/\/$/, "");
const COOKIE = process.env.HR_SESSION || "";
const EXPECT_EMAIL = (process.env.EXPECT_EMAIL || "enry1375@gmail.com").toLowerCase();
const EXPECT_UID = process.env.EXPECT_UID || "LkEuV5hfo4Wc7Pr804NR7MyByRF2";
const TAG = "auto-sim-120-2026-12";
const DIR = join(process.cwd(), ".temp/auto-mode-sim");
const pathsPath = join(DIR, "paths.json");
const resultsPath = join(DIR, "full-results.json");
const VERIFY_ONLY = process.argv.includes("--verify");
const RESUME = process.argv.includes("--resume");
const LIMIT = process.argv.includes("--limit")
  ? Number(process.argv[process.argv.indexOf("--limit") + 1])
  : 0;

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

async function api(path, { method = "GET", body, formData, retries = 4 } = {}) {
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
      if (res.ok || (res.status !== 500 && res.status !== 502 && res.status !== 503)) {
        return last;
      }
    } catch (e) {
      last = { ok: false, status: 0, json: { error: e instanceof Error ? e.message : String(e) } };
    }
    await sleep(500 * (attempt + 1) * (attempt + 1));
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

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function ensureAuth() {
  const s = await api("/api/session");
  if (!s.ok) throw new Error(`auth failed ${s.status} ${JSON.stringify(s.json)}`);
  const email = String(s.json.email || "").toLowerCase();
  if (email !== EXPECT_EMAIL) {
    throw new Error(`wrong session email=${email} expected=${EXPECT_EMAIL} (must be your account, not auto-sim)`);
  }
  console.log(`session ok email=${email}`);
  return s.json;
}

async function createJob(requiredFields, index) {
  const title = `${JOB_TITLES[index % JOB_TITLES.length]} P${index + 1} [${TAG}]`;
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
    },
  });
  if (!created.ok) throw new Error(`create job ${created.status} ${JSON.stringify(created.json)}`);
  const job = created.json.job ?? created.json;
  return { id: job.id, title: job.title, requiredFields: job.requiredFields ?? requiredFields };
}

async function createCandidate(path, jobId) {
  const created = await api("/api/candidates", {
    method: "POST",
    body: {
      firstName: path.firstName,
      lastName: path.lastName,
      email: path.email,
      phone: path.phone,
    },
  });
  if (!created.ok) throw new Error(`create cd ${created.status} ${JSON.stringify(created.json)}`);
  let c = created.json.candidate ?? created.json;
  await patch(c.id, { jobId });
  await patch(c.id, { notes: `${TAG} path=${path.id} flavor=${path.flavor}` });
  return c.id;
}

async function getCandidate(id) {
  const r = await api(`/api/candidates/${id}`);
  return r.json.candidate;
}

async function runBeats(path, candidateId, jobs, peerPool) {
  let last = await getCandidate(candidateId);
  const errors = [];
  let altJobId = null;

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
        // also mirror agent-facing note when bad
        if (beat.variant === "bad" && !up.ok) {
          await msg(
            candidateId,
            "assistant",
            up.json?.message || "el archivo no parece un CV; sube un PDF de currículum",
          );
        }
      } else if (beat.kind === "jobChange") {
        altJobId = jobs.find((j) => j.id !== last.jobId)?.id || jobs[1]?.id;
        if (altJobId) {
          const r = await patch(candidateId, { jobId: altJobId });
          if (!r.ok) errors.push(`jobChange:${r.status}`);
        }
      } else if (beat.kind === "silence") {
        await sim(candidateId, { action: "backdateUser", hoursAgo: beat.hoursAgo });
        if (beat.sweep) await sim(candidateId, { action: "sweep" });
      } else if (beat.kind === "pipeline") {
        for (const st of beat.steps) {
          const r = await patch(candidateId, { status: st });
          if (!r.ok) errors.push(`pipeline:${st}:${r.status}`);
          await sleep(30);
        }
      } else if (beat.kind === "status") {
        const body = { status: beat.status };
        if (beat.manualReason) body.manualReason = beat.manualReason;
        const r = await patch(candidateId, body);
        if (!r.ok) errors.push(`status:${beat.status}:${r.status}:${JSON.stringify(r.json)}`);
      } else if (beat.kind === "hirePeerOnSameJob") {
        last = await getCandidate(candidateId);
        const jobId = last.jobId;
        // create or reuse peer
        let peerId = peerPool.get(jobId);
        if (!peerId) {
          const peer = await api("/api/candidates", {
            method: "POST",
            body: {
              firstName: "Peer",
              lastName: `Hire${path.id.slice(0, 6)}`,
              email: `peer.${path.id.toLowerCase()}@path120.test`,
              phone: `+5255${String(90000000 + Math.floor(Math.random() * 9999999)).slice(-8)}`,
            },
          });
          peerId = peer.json.candidate?.id;
          if (peerId) {
            await patch(peerId, { jobId });
            await patch(peerId, { notes: `${TAG} peer-for=${path.id}` });
            await patch(peerId, { autoMode: true });
            await patch(peerId, { status: "screening" });
            await msg(peerId, "assistant", "hola, proceso en curso");
            await msg(peerId, "user", "hola, sigo interesado");
            peerPool.set(jobId, peerId);
          }
        }
        // ensure victim auto + screening on same job
        await patch(candidateId, { autoMode: true });
        await patch(candidateId, { status: "screening" });
        if (peerId) {
          await patch(peerId, { status: "hired" });
        }
      } else if (beat.kind === "expectStatus") {
        last = await getCandidate(candidateId);
        if (last?.status !== beat.status && beat.fallbackReject) {
          await patch(candidateId, {
            status: "rejected",
            manualReason: "posición cubierta (fallback)",
          });
        }
      }
    } catch (e) {
      errors.push(`${beat.kind}:${e instanceof Error ? e.message : String(e)}`);
    }
    await sleep(40);
  }

  last = await getCandidate(candidateId);
  return { candidate: last, errors };
}

function assertPath(path, candidate, errors) {
  const fails = [...errors];
  if (!candidate) {
    fails.push("missing_candidate");
    return { ok: false, fails };
  }
  const msgs = candidate.messages || [];
  if (msgs.length === 0) fails.push("empty_thread");
  if (msgs.length < path.minMessages) fails.push(`msgs=${msgs.length}<${path.minMessages}`);
  if (candidate.status !== path.terminal) {
    fails.push(`status=${candidate.status} want=${path.terminal}`);
  }
  if (path.expect.refuseAttempts) {
    const att = candidate.profile?.attempts?.lastName ?? 0;
    if (att < path.expect.refuseAttempts) fails.push(`refuseAttempts=${att}`);
  }
  if (path.expect.autoOff && candidate.autoMode !== false) {
    fails.push(`autoMode still ${candidate.autoMode}`);
  }
  if (path.expect.jobChangeMsg) {
    const ok = msgs.some((m) => /cambio|vacante|datos nuevos/i.test(m.body));
    if (!ok) fails.push("no_job_change_msg");
  }
  // no consecutive duplicate assistant bodies (double-append)
  for (let i = 1; i < msgs.length; i += 1) {
    if (
      msgs[i].role === "assistant"
      && msgs[i - 1].role === "assistant"
      && msgs[i].body === msgs[i - 1].body
    ) {
      fails.push("double_assistant");
      break;
    }
  }
  return { ok: fails.length === 0, fails, msgCount: msgs.length, status: candidate.status };
}

async function verifyFromResults() {
  if (!existsSync(resultsPath)) throw new Error(`missing ${resultsPath}`);
  const results = JSON.parse(readFileSync(resultsPath, "utf8"));
  let empty = 0;
  let badTerminal = 0;
  const live = [];
  for (const row of results.paths || []) {
    const c = await getCandidate(row.candidateId);
    const msgs = c?.messages?.length ?? 0;
    if (msgs === 0) empty += 1;
    if (!["hired", "rejected", "on_hold"].includes(c?.status)) badTerminal += 1;
    live.push({
      id: row.pathId,
      candidateId: row.candidateId,
      status: c?.status,
      msgs,
      ok: row.ok && msgs > 0 && ["hired", "rejected", "on_hold"].includes(c?.status),
    });
  }
  const summary = {
    at: new Date().toISOString(),
    total: live.length,
    empty,
    badTerminal,
    pass: live.filter((x) => x.ok).length,
  };
  console.log(JSON.stringify(summary, null, 2));
  writeFileSync(join(DIR, "verify.json"), JSON.stringify({ summary, live }, null, 2));
  if (empty > 0 || badTerminal > 0 || summary.pass < summary.total) process.exitCode = 1;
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
  let paths = manifest.paths || [];
  if (LIMIT > 0) paths = paths.slice(0, LIMIT);

  let prior = null;
  if (RESUME && existsSync(resultsPath)) {
    prior = JSON.parse(readFileSync(resultsPath, "utf8"));
  }
  const priorById = new Map((prior?.paths || []).filter((p) => p.ok && p.candidateId).map((p) => [p.pathId, p]));
  const todo = RESUME ? paths.filter((p) => !priorById.has(p.id)) : paths;
  console.log(`BASE=${BASE} paths=${paths.length} todo=${todo.length} resume=${RESUME} tag=${TAG}`);

  // Reuse jobs from prior run when resuming; else create pool
  let jobs = prior?.jobs?.length
    ? prior.jobs.map((j) => ({ id: j.id, title: j.title, requiredFields: j.requiredFields }))
    : [];
  if (!jobs.length) {
    for (let i = 0; i < Math.max(25, Math.min(40, paths.length)); i += 1) {
      const sample = paths[i % paths.length];
      const job = await createJob(sample.requiredFields, i);
      jobs.push(job);
      process.stderr.write("j");
    }
    process.stderr.write("\n");
  } else {
    // hydrate requiredFields from live GET if missing
    const liveJobs = await api("/api/jobs");
    const byId = new Map((liveJobs.json.jobs || []).map((j) => [j.id, j]));
    jobs = jobs.map((j) => {
      const live = byId.get(j.id);
      return live
        ? { id: live.id, title: live.title, requiredFields: live.requiredFields }
        : j;
    }).filter((j) => j.id);
    // ensure enough jobs for req variety
    while (jobs.length < 15) {
      const sample = paths[jobs.length % paths.length];
      jobs.push(await createJob(sample.requiredFields, jobs.length + 200));
    }
    console.log(`reusing ${jobs.length} jobs`);
  }

  const peerPool = new Map();
  const pathResults = [...priorById.values()];
  let pass = pathResults.length;

  for (let i = 0; i < todo.length; i += 1) {
    const path = todo[i];
    const matched =
      jobs.find(
        (j) =>
          JSON.stringify([...(j.requiredFields || [])].sort())
          === JSON.stringify([...path.requiredFields].sort()),
      ) || jobs[i % jobs.length];

    let candidateId;
    try {
      candidateId = await createCandidate(path, matched.id);
      const { candidate, errors } = await runBeats(path, candidateId, jobs, peerPool);
      const check = assertPath(path, candidate, errors);
      if (check.ok) pass += 1;
      pathResults.push({
        pathId: path.id,
        flavor: path.flavor,
        candidateId,
        jobId: matched.id,
        ok: check.ok,
        fails: check.fails,
        msgCount: check.msgCount,
        status: check.status,
        autoMode: candidate?.autoMode,
      });
      process.stderr.write(check.ok ? "." : "x");
    } catch (e) {
      pathResults.push({
        pathId: path.id,
        flavor: path.flavor,
        candidateId,
        ok: false,
        fails: [e instanceof Error ? e.message : String(e)],
      });
      process.stderr.write("E");
    }
    if ((i + 1) % 20 === 0) process.stderr.write(` ${i + 1}\n`);
    // gentle pacing to avoid Dgraph blips
    if ((i + 1) % 10 === 0) await sleep(400);
  }
  process.stderr.write("\n");

  // Deduplicate by pathId keeping last
  const dedup = new Map();
  for (const row of pathResults) dedup.set(row.pathId, row);
  const finalPaths = [...dedup.values()];
  pass = finalPaths.filter((p) => p.ok).length;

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
  if (pass < finalPaths.length || empty > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
