#!/usr/bin/env node
/**
 * Seed ≥20 jobs + ≥20 candidates on a live HR Assist host.
 * Usage:
 *   HR_SESSION=... BASE_URL=https://host node scripts/auto-mode-sim/seed-prod.mjs
 * Writes .temp/auto-mode-sim/seed.json (not deleted).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = (process.env.BASE_URL || process.env.PUBLIC_ORIGIN || "http://127.0.0.1:3010").replace(/\/$/, "");
const COOKIE = process.env.HR_SESSION || "";
const TAG = "auto-sim-2026-12";
const OUT = join(process.cwd(), ".temp/auto-mode-sim");

async function api(path, { method = "GET", body } = {}) {
  const headers = { "content-type": "application/json" };
  if (COOKIE) headers.cookie = COOKIE.includes("=") ? COOKIE : `hr_session=${COOKIE}`;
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
    json = { raw: text.slice(0, 200) };
  }
  if (!res.ok) {
    throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json)}`);
  }
  return json;
}

const JOB_SPECS = [
  { title: "Rider CDMX Centro", requiredFields: ["firstName", "lastName", "hasLicense", "city"] },
  { title: "Repartidor Moto Polanco", requiredFields: ["firstName", "lastName", "hasLicense"] },
  { title: "Almacén Coyoacán", requiredFields: ["firstName", "lastName", "email"] },
  { title: "Picker Dark Kitchen", requiredFields: ["firstName", "lastName", "cv"] },
  { title: "Rider Bicicleta Roma", requiredFields: ["firstName", "lastName", "city"] },
  { title: "Operador CEDIS Norte", requiredFields: ["firstName", "lastName", "email", "cv"] },
  { title: "Rider Express Sur", requiredFields: ["firstName", "lastName", "hasLicense", "email"] },
  { title: "Ayudante General", requiredFields: ["firstName", "lastName"] },
  { title: "Rider Nocturno", requiredFields: ["firstName", "lastName", "hasLicense"] },
  { title: "Empaque Almacén", requiredFields: ["firstName", "lastName", "cv"] },
];

function expandJobs() {
  const out = [];
  for (let i = 0; i < 20; i += 1) {
    const base = JOB_SPECS[i % JOB_SPECS.length];
    out.push({
      title: `${base.title} #${i + 1} [${TAG}]`,
      jdUrl: `https://example.com/jd/${TAG}/${i + 1}`,
      contact: `ops+${i}@sazon.test`,
      location: "CDMX",
      employmentType: "full-time",
      status: "open",
      requiredFields: base.requiredFields,
    });
  }
  return out;
}

const FIRST = [
  "Ana", "Luis", "Carla", "Pedro", "María", "Diego", "Sofía", "Jorge", "Elena", "Marco",
  "Paula", "Iván", "Lucía", "Héctor", "Nora", "Raúl", "Inés", "Tomás", "Vera", "Bruno",
];
const LAST = [
  "Ruiz", "López", "García", "Pérez", "Sánchez", "Ramírez", "Torres", "Flores", "Vargas", "Castro",
  "Morales", "Reyes", "Ortiz", "Guzmán", "Ríos", "Mendoza", "Aguilar", "Navarro", "Ramos", "Cruz",
];

async function main() {
  mkdirSync(OUT, { recursive: true });
  console.log(`BASE=${BASE}`);
  const health = await fetch(`${BASE}/`).then((r) => r.status).catch((e) => e.message);
  console.log(`probe / → ${health}`);

  const jobs = [];
  for (const spec of expandJobs()) {
    const created = await api("/api/jobs", { method: "POST", body: spec });
    const job = created.job ?? created;
    jobs.push({ id: job.id, title: job.title, requiredFields: job.requiredFields });
    process.stderr.write("j");
  }
  process.stderr.write("\n");

  const candidates = [];
  for (let i = 0; i < 20; i += 1) {
    const job = jobs[i % jobs.length];
    const firstName = FIRST[i];
    const lastName = LAST[i];
    const created = await api("/api/candidates", {
      method: "POST",
      body: {
        firstName,
        lastName,
        email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}.${i}@auto-sim.test`,
        phone: `+525555${String(100000 + i).slice(-6)}`,
      },
    });
    let candidate = created.candidate ?? created;
    const withJob = await api(`/api/candidates/${candidate.id}`, {
      method: "PATCH",
      body: { jobId: job.id },
    });
    candidate = withJob.candidate ?? candidate;
    const withNotes = await api(`/api/candidates/${candidate.id}`, {
      method: "PATCH",
      body: { notes: `${TAG} seed job=${job.title}` },
    });
    candidate = withNotes.candidate ?? candidate;
    // move a subset into interested/screening
    if (i % 3 === 1) {
      const m = await api(`/api/candidates/${candidate.id}`, {
        method: "PATCH",
        body: { status: "interested" },
      });
      candidate = m.candidate ?? candidate;
    } else if (i % 3 === 2) {
      const m = await api(`/api/candidates/${candidate.id}`, {
        method: "PATCH",
        body: { status: "screening" },
      });
      candidate = m.candidate ?? candidate;
    }
    candidates.push({
      id: candidate.id,
      name: `${firstName} ${lastName}`,
      jobId: job.id,
      status: candidate.status,
    });
    process.stderr.write("c");
  }
  process.stderr.write("\n");

  const manifest = { base: BASE, tag: TAG, at: new Date().toISOString(), jobs, candidates };
  writeFileSync(join(OUT, "seed.json"), JSON.stringify(manifest, null, 2));
  console.log(`wrote ${jobs.length} jobs, ${candidates.length} candidates → ${join(OUT, "seed.json")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
