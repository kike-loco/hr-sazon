#!/usr/bin/env node
/**
 * Local file-store seed: demo jobs, stage prefills, fictional candidates.
 *
 * Does not create Firebase users, recruiter logins, emails, or passwords.
 * ACL users (hr-web / groot) stay in dgraph-acl-init; that is infra, not product seed.
 *
 * Usage:
 *   node scripts/seed-local.mjs
 *
 * Env (optional):
 *   STORE_PATH, JOBS_PATH, PREFILLS_PATH
 *   SEED_RECRUITER_ID  owner uid for demo rows (default local-demo).
 *                      File-store demo ids are reassigned to the signed-in recruiter on board load.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomBytes } from "node:crypto";

const ROOT = process.cwd();
const STORE_PATH = resolve(process.env.STORE_PATH ?? "data/store.json");
const JOBS_PATH = resolve(process.env.JOBS_PATH ?? "data/jobs.json");
const PREFILLS_PATH = resolve(process.env.PREFILLS_PATH ?? "data/prefills.json");
const RECRUITER_ID = (process.env.SEED_RECRUITER_ID || "local-demo").trim() || "local-demo";
const ORGANIZATION_ID = "hr-challenge";

const STATUSES = [
  "sourcing",
  "interested",
  "screening",
  "hr_interview",
  "technical_interview",
  "final_interview",
  "offer",
  "hired",
  "rejected",
  "on_hold",
];

const DEMO_PEOPLE = [
  {
    id: "demo-ana-ruiz",
    firstName: "Ana",
    lastName: "Ruiz",
    fullName: "Ana Ruiz",
    phone: "+34600111001",
    status: "hr_interview",
    summary: "Ana Ruiz · Madrid · licencia sí · full-time · 2 años · Glovo",
    city: "Madrid",
    country: "ES",
    hasLicense: true,
    jobKey: "madrid-rider",
  },
  {
    id: "demo-luis-mora",
    firstName: "Luis",
    lastName: "Mora",
    fullName: "Luis Mora",
    phone: "+34600111002",
    status: "rejected",
    summary: "Luis Mora · licencia no",
    hasLicense: false,
    jobKey: null,
  },
  {
    id: "demo-marta-diaz",
    firstName: "Marta",
    lastName: "Díaz",
    fullName: "Marta Díaz",
    phone: "+34600111003",
    status: "screening",
    summary: "Marta Díaz · Guadalajara · licencia sí",
    city: "Guadalajara",
    country: "MX",
    hasLicense: true,
    jobKey: "gdl-rider",
  },
  {
    id: "demo-diego-soto",
    firstName: "Diego",
    lastName: "Soto",
    fullName: "Diego Soto",
    phone: "+34600111004",
    status: "sourcing",
    summary: "Diego Soto · pendiente de ciudad",
    hasLicense: true,
    jobKey: null,
  },
  {
    id: "demo-sofia-vega",
    firstName: "Sofía",
    lastName: "Vega",
    fullName: "Sofía Vega",
    phone: "+52555111005",
    status: "interested",
    summary: "Sofía Vega · CDMX · part-time",
    city: "Ciudad de México",
    country: "MX",
    hasLicense: true,
    jobKey: "cdmx-rider",
  },
];

const DEMO_JOBS = [
  {
    key: "madrid-rider",
    id: "demo-job-madrid-rider",
    title: "Rider Madrid Centro",
    jdUrl: "https://example.com/jd/madrid-rider",
    contact: "ops@example.com",
    location: "Madrid",
    employmentType: "full-time",
    notes: "Local demo posting. Not a live vacancy.",
    status: "open",
    requiredFields: ["firstName", "lastName", "hasLicense", "city"],
  },
  {
    key: "gdl-rider",
    id: "demo-job-gdl-rider",
    title: "Repartidor Guadalajara",
    jdUrl: "https://example.com/jd/gdl-rider",
    contact: "ops@example.com",
    location: "Guadalajara",
    employmentType: "full-time",
    notes: "Local demo posting. Not a live vacancy.",
    status: "open",
    requiredFields: ["firstName", "lastName", "hasLicense", "city"],
  },
  {
    key: "cdmx-rider",
    id: "demo-job-cdmx-rider",
    title: "Rider CDMX Centro",
    jdUrl: "https://example.com/jd/cdmx-rider",
    contact: "ops@example.com",
    location: "Ciudad de México",
    employmentType: "part-time",
    notes: "Local demo posting. Not a live vacancy.",
    status: "open",
    requiredFields: ["firstName", "lastName", "city"],
  },
];

function nowIso() {
  return new Date().toISOString();
}

function readJson(path, key) {
  try {
    const body = JSON.parse(readFileSync(path, "utf8"));
    const rows = body?.[key];
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

function writeJson(path, key, rows) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify({ [key]: rows }, null, 2)}\n`, "utf8");
}

function loadCatalog(locale) {
  const file = resolve(ROOT, `apps/web/messages/${locale}.json`);
  const body = JSON.parse(readFileSync(file, "utf8"));
  return body.quickReplies ?? {};
}

function buildPrefills() {
  const en = loadCatalog("en");
  const es = loadCatalog("es");
  const now = nowIso();
  const out = [];
  for (const status of STATUSES) {
    const enList = Array.isArray(en[status]) ? en[status] : [];
    const esList = Array.isArray(es[status]) ? es[status] : [];
    const count = Math.max(enList.length, esList.length);
    for (let i = 0; i < count; i += 1) {
      const textEn = String(enList[i] ?? esList[i] ?? "");
      const textEs = String(esList[i] ?? enList[i] ?? "");
      if (!textEn.trim() && !textEs.trim()) continue;
      out.push({
        id: `demo-prefill-${status}-${i + 1}`,
        status,
        textEn,
        textEs,
        updatedAt: now,
      });
    }
  }
  return out;
}

function mergeById(existing, incoming) {
  const byId = new Map(existing.map((row) => [row.id, row]));
  for (const row of incoming) {
    if (!byId.has(row.id)) byId.set(row.id, row);
  }
  return [...byId.values()];
}

function assertNoAccounts(payload) {
  const blob = JSON.stringify(payload).toLowerCase();
  const banned = ["password", "firebase", "refresh_token", "id_token"];
  for (const word of banned) {
    if (blob.includes(word)) {
      throw new Error(`seed refused: payload mentions ${word}`);
    }
  }
  if (payload.users || payload.accounts || payload.recruiters) {
    throw new Error("seed refused: user/account records are out of scope");
  }
}

function buildJobs() {
  const now = nowIso();
  return DEMO_JOBS.map((job) => ({
    id: job.id,
    title: job.title,
    jdUrl: job.jdUrl,
    contact: job.contact,
    location: job.location,
    employmentType: job.employmentType,
    notes: job.notes,
    status: job.status,
    requiredFields: job.requiredFields,
    updatedAt: now,
  }));
}

function buildCandidates(jobsByKey) {
  const now = Date.now();
  return DEMO_PEOPLE.map((person, index) => {
    const created = new Date(now - (DEMO_PEOPLE.length - index) * 60_000).toISOString();
    const job = person.jobKey ? jobsByKey.get(person.jobKey) : null;
    const candidate = {
      id: person.id,
      clientSlug: "grupo-sazon",
      organizationId: ORGANIZATION_ID,
      recruiterId: RECRUITER_ID,
      invitedBy: {
        uid: RECRUITER_ID,
        email: `${RECRUITER_ID}@local.invalid`,
        name: "Local demo",
      },
      channel: "whatsapp",
      phone: person.phone,
      language: "es",
      status: person.status,
      profile: {
        attempts: {},
        firstName: person.firstName,
        lastName: person.lastName,
        fullName: person.fullName,
        hasLicense: person.hasLicense,
        city: person.city,
        country: person.country,
        cityInZone: person.city ? true : undefined,
      },
      messages: [],
      token: randomBytes(16).toString("hex"),
      tokenActive: true,
      cadenceSalt: 1 + (index % 30),
      pendingConfirm: null,
      awaiting: "fullName",
      summary: person.summary,
      slots: [],
      emotion: "neutral",
      nudgeSent: false,
      createdAt: created,
      updatedAt: created,
    };
    if (job) candidate.jobId = job.id;
    return candidate;
  });
}

function main() {
  const jobs = buildJobs();
  const jobsByKey = new Map(DEMO_JOBS.map((job, i) => [job.key, jobs[i]]));
  const prefills = buildPrefills();
  const candidates = buildCandidates(jobsByKey);

  const jobsOut = mergeById(readJson(JOBS_PATH, "jobs"), jobs);
  const prefillsOut = mergeById(readJson(PREFILLS_PATH, "prefills"), prefills);
  const candidatesOut = mergeById(readJson(STORE_PATH, "candidates"), candidates);

  const payload = { jobs: jobsOut, prefills: prefillsOut, candidates: candidatesOut };
  assertNoAccounts({ jobs: jobsOut, prefills: prefillsOut, candidates: candidatesOut });

  writeJson(JOBS_PATH, "jobs", jobsOut);
  writeJson(PREFILLS_PATH, "prefills", prefillsOut);
  writeJson(STORE_PATH, "candidates", candidatesOut);

  console.log(`jobs     ${jobs.length} demo rows → ${JOBS_PATH} (board ${jobsOut.length})`);
  console.log(`prefills ${prefills.length} demo rows → ${PREFILLS_PATH} (board ${prefillsOut.length})`);
  console.log(`people   ${candidates.length} demo rows → ${STORE_PATH} (board ${candidatesOut.length})`);
  console.log("no recruiter accounts, Firebase users, or login passwords were written");
}

main();
