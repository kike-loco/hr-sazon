#!/usr/bin/env node
/**
 * Deterministic ≥120 Auto Mode path specs (in-app, to terminal).
 * Usage: node scripts/auto-mode-sim/generate-paths.mjs
 * Writes .temp/auto-mode-sim/paths.json
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const TAG = process.env.SIM_TAG || "auto-sim-120-v2-2026-12";
const OUT = join(process.cwd(), ".temp/auto-mode-sim");
const TARGET = 120;
const MIN_MSGS = 8;

const REQ = {
  FL: ["firstName", "lastName"],
  FL_lic: ["firstName", "lastName", "hasLicense"],
  FL_city: ["firstName", "lastName", "city"],
  FL_email: ["firstName", "lastName", "email"],
  FL_cv: ["firstName", "lastName", "cv"],
};
const REQ_KEYS = Object.keys(REQ);

const FIRST = [
  "Ana", "Luis", "Carla", "Pedro", "María", "Diego", "Sofía", "Jorge", "Elena", "Marco",
  "Paula", "Iván", "Lucía", "Héctor", "Nora", "Raúl", "Inés", "Tomás", "Vera", "Bruno",
  "Kim", "Omar", "Rita", "Saúl", "Tania",
];
const LAST = [
  "Ruiz", "López", "García", "Pérez", "Sánchez", "Ramírez", "Torres", "Flores", "Vargas", "Castro",
  "Morales", "Reyes", "Ortiz", "Guzmán", "Ríos", "Mendoza", "Aguilar", "Navarro", "Ramos", "Cruz",
  "Ibarra", "Núñez", "Pineda", "Solís", "Vega",
];

/** Flavor → default terminal + min messages + scenario flags */
const FLAVORS = [
  { id: "happy_complete", terminal: "hired", minMessages: MIN_MSGS },
  { id: "refuse_then_continue", terminal: "hired", minMessages: MIN_MSGS, refuse: true },
  { id: "refuse_then_reject", terminal: "rejected", minMessages: MIN_MSGS, refuse: true },
  { id: "silence_recover", terminal: "hired", minMessages: MIN_MSGS, silence: "recover" },
  { id: "silence_to_hold", terminal: "on_hold", minMessages: MIN_MSGS, silence: "hold" },
  { id: "typo_confirm_yes", terminal: "hired", minMessages: MIN_MSGS, typo: "yes", needEmail: true },
  { id: "typo_deny_retry", terminal: "hired", minMessages: MIN_MSGS, typo: "deny", needEmail: true },
  { id: "pdf_bad_then_ok", terminal: "hired", minMessages: MIN_MSGS, pdf: "bad_then_ok", needCv: true },
  { id: "pdf_fail_hold", terminal: "on_hold", minMessages: MIN_MSGS, pdf: "fail", needCv: true },
  { id: "job_change_mid", terminal: "hired", minMessages: MIN_MSGS, jobChange: true },
  { id: "hired_other_victim", terminal: "rejected", minMessages: MIN_MSGS, hiredOther: true },
  { id: "opt_out_reject", terminal: "rejected", minMessages: MIN_MSGS, optOut: true },
  { id: "rollback_forward", terminal: "hired", minMessages: MIN_MSGS, rollback: "once" },
  { id: "rollback_then_hire", terminal: "hired", minMessages: MIN_MSGS, rollback: "twice" },
  { id: "salary_distract_then_complete", terminal: "hired", minMessages: MIN_MSGS, salaryAsk: true },
];

function profileTurns(first, last, reqKey, extra = []) {
  const turns = ["hola", `me llamo ${first} ${last}`];
  if (reqKey === "FL_lic" || reqKey.includes("lic")) turns.push("sí tengo licencia de moto");
  if (reqKey === "FL_city") turns.push("estoy en cdmx");
  if (reqKey === "FL_email") turns.push(`mi correo es ${first.toLowerCase()}.${last.toLowerCase()}@gmail.com`);
  turns.push(...extra);
  return turns;
}

function buildBeats(flavor, first, last, reqKey, pathIndex) {
  const req = REQ[reqKey];
  const beats = [];
  beats.push({ kind: "autoOn" });
  beats.push({ kind: "greet", text: `hola, soy Nuria de Grupo Sazón — te escribo por la vacante` });

  if (flavor.optOut) {
    beats.push({ kind: "user", text: "hola" });
    beats.push({ kind: "user", text: "no me interesa, gracias" });
    beats.push({ kind: "status", status: "rejected", manualReason: "opt-out candidato" });
    return { beats, userTurnsInline: true };
  }

  if (flavor.refuse) {
    beats.push({ kind: "clearLastName", firstName: first });
    beats.push({ kind: "user", text: "hola" });
    beats.push({ kind: "user", text: "no quiero darlo" });
    beats.push({ kind: "user", text: "prefiero no" });
    if (flavor.id === "refuse_then_reject") {
      beats.push({ kind: "status", status: "rejected", manualReason: "no compartió apellido" });
      return { beats, userTurnsInline: true };
    }
    // continue with last name after soft skip
    beats.push({ kind: "user", text: last });
  } else {
    beats.push({ kind: "user", text: "hola" });
    if (flavor.salaryAsk) {
      beats.push({ kind: "user", text: "¿cuánto pagan?" });
    }
    beats.push({ kind: "user", text: `me llamo ${first} ${last}` });
  }

  if (flavor.typo) {
    beats.push({ kind: "ensureEmailJob" });
    beats.push({ kind: "user", text: "mi correo es persona@gmial.com" });
    if (flavor.typo === "yes") {
      beats.push({ kind: "user", text: "sí" });
    } else {
      beats.push({ kind: "user", text: "no" });
      beats.push({
        kind: "user",
        text: `mi correo es ${first.toLowerCase()}.${last.toLowerCase()}${pathIndex}@gmail.com`,
      });
    }
  } else if (req.includes("email") && !flavor.typo) {
    beats.push({
      kind: "user",
      text: `mi correo es ${first.toLowerCase()}.${last.toLowerCase()}${pathIndex}@gmail.com`,
    });
  }

  if (req.includes("hasLicense") && !flavor.refuse) {
    beats.push({ kind: "user", text: "tengo licencia" });
  } else if (req.includes("hasLicense") && flavor.refuse) {
    beats.push({ kind: "user", text: "sí tengo licencia" });
  }

  if (req.includes("city")) {
    beats.push({ kind: "user", text: pathIndex % 2 === 0 ? "vivo en cdmx" : "estoy en guadalajara" });
  }

  if (flavor.pdf === "bad_then_ok") {
    beats.push({ kind: "uploadCv", variant: "bad" });
    beats.push({ kind: "uploadCv", variant: "good" });
    beats.push({ kind: "user", text: "ya te mandé el cv" });
  } else if (flavor.pdf === "fail") {
    beats.push({ kind: "uploadCv", variant: "bad" });
    beats.push({ kind: "user", text: "luego te mando otro archivo" });
  } else if (req.includes("cv")) {
    beats.push({ kind: "uploadCv", variant: "good" });
    beats.push({ kind: "user", text: "ahí va mi cv" });
  }

  if (flavor.jobChange) {
    beats.push({ kind: "jobChange" });
    beats.push({ kind: "user", text: "ok, me digues qué falta de la nueva" });
    if (req.includes("hasLicense")) beats.push({ kind: "user", text: "sí tengo licencia" });
    if (req.includes("city")) beats.push({ kind: "user", text: "sigo en cdmx" });
  }

  if (flavor.silence === "recover") {
    beats.push({ kind: "user", text: "luego te escribo" });
    beats.push({ kind: "silence", hoursAgo: 2.1, sweep: true });
    beats.push({ kind: "user", text: "ya estoy, seguimos" });
    if (req.includes("hasLicense")) beats.push({ kind: "user", text: "tengo licencia" });
  } else if (flavor.silence === "hold") {
    beats.push({ kind: "user", text: "luego te escribo" });
    beats.push({ kind: "silence", hoursAgo: 2.1, sweep: true });
    beats.push({ kind: "silence", hoursAgo: 5.1, sweep: true });
    // auto off; RC parks
    beats.push({ kind: "status", status: "on_hold" });
    return { beats, userTurnsInline: true };
  }

  if (flavor.hiredOther) {
    beats.push({ kind: "pipeline", steps: ["interested", "screening", "hr_interview"] });
    beats.push({ kind: "hirePeerOnSameJob" });
    // victim should be auto-rejected; if not, force reject
    beats.push({ kind: "expectStatus", status: "rejected", fallbackReject: true });
    return { beats, userTurnsInline: true };
  }

  // Pipeline toward terminal
  const forward = ["interested", "screening", "hr_interview", "technical_interview", "final_interview", "offer"];
  if (flavor.rollback === "once") {
    beats.push({ kind: "pipeline", steps: ["interested", "screening", "hr_interview"] });
    beats.push({ kind: "status", status: "screening" }); // retroceso
    beats.push({ kind: "user", text: "¿me regresaron de etapa?" });
    beats.push({ kind: "pipeline", steps: ["hr_interview", "technical_interview", "offer"] });
  } else if (flavor.rollback === "twice") {
    beats.push({ kind: "pipeline", steps: ["interested", "screening", "hr_interview", "offer"] });
    beats.push({ kind: "status", status: "final_interview" });
    beats.push({ kind: "user", text: "ok, volvemos a final" });
    beats.push({ kind: "status", status: "technical_interview" });
    beats.push({ kind: "user", text: "entendido, seguimos" });
    beats.push({ kind: "pipeline", steps: ["final_interview", "offer"] });
  } else {
    beats.push({ kind: "pipeline", steps: forward.slice(0, 4) });
  }

  if (flavor.terminal === "hired") {
    beats.push({ kind: "status", status: "hired" });
  } else if (flavor.terminal === "rejected") {
    beats.push({ kind: "status", status: "rejected", manualReason: `path ${flavor.id}` });
  } else if (flavor.terminal === "on_hold") {
    beats.push({ kind: "status", status: "on_hold" });
  }

  return { beats, userTurnsInline: true };
}

function generate() {
  const paths = [];
  let i = 0;
  // Expand: flavors × reqKeys × name variants until ≥ TARGET
  while (paths.length < TARGET) {
    const flavor = FLAVORS[i % FLAVORS.length];
    let reqKey = REQ_KEYS[Math.floor(i / FLAVORS.length) % REQ_KEYS.length];
    if (flavor.needEmail) reqKey = "FL_email";
    if (flavor.needCv) reqKey = "FL_cv";

    const first = FIRST[i % FIRST.length];
    const last = LAST[(i * 3) % LAST.length];
    const id = `P${String(paths.length + 1).padStart(3, "0")}-${flavor.id}-${reqKey}`;

    const { beats } = buildBeats(flavor, first, last, reqKey, i);

    paths.push({
      id,
      tag: TAG,
      flavor: flavor.id,
      terminal: flavor.terminal,
      reqKey,
      requiredFields: REQ[reqKey],
      firstName: first,
      lastName: last,
      email: `${first.toLowerCase()}.${last.toLowerCase()}.${paths.length}@path120.test`,
      phone: `+5255${String(10000000 + paths.length).slice(-8)}`,
      minMessages: flavor.minMessages,
      expect: {
        terminal: flavor.terminal,
        minMessages: flavor.minMessages,
        refuseAttempts: flavor.refuse ? 2 : undefined,
        autoOff: flavor.silence === "hold" ? true : undefined,
        pendingTypoCleared: flavor.typo === "yes" ? true : undefined,
        jobChangeMsg: flavor.jobChange ? true : undefined,
      },
      beats,
    });
    i += 1;
    if (i > 500) break; // safety
  }
  return paths.slice(0, Math.max(TARGET, paths.length));
}

const paths = generate();
mkdirSync(OUT, { recursive: true });
const manifest = {
  at: new Date().toISOString(),
  tag: TAG,
  count: paths.length,
  terminals: paths.reduce((acc, p) => {
    acc[p.terminal] = (acc[p.terminal] || 0) + 1;
    return acc;
  }, {}),
  flavors: paths.reduce((acc, p) => {
    acc[p.flavor] = (acc[p.flavor] || 0) + 1;
    return acc;
  }, {}),
  paths,
};
writeFileSync(join(OUT, "paths.json"), JSON.stringify(manifest, null, 2));
console.log(`wrote ${paths.length} paths → ${join(OUT, "paths.json")}`);
console.log("terminals", manifest.terminals);
console.log("flavors", manifest.flavors);
