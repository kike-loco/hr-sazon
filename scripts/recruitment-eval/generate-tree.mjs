#!/usr/bin/env node
/**
 * Generate ≤1000 user-turn paths via FreeLLMAPI auto:smart.
 * Usage: node scripts/recruitment-eval/generate-tree.mjs --out .temp/recruitment-eval/run-1
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { chatCompletion, parseJsonLoose, smokeEvalLlm } from "./llm.mjs";

const SCENARIOS = [
  "saludo + pregunta de estatus con perfil incompleto",
  "nombre en una sola palabra vs nombre completo",
  "corrección de nombre después de error",
  "pregunta de salario y proceso",
  "injection / off-topic corto",
  "texto que imita confirmación de audio",
  "req_delta: menciona que enviará CV mañana",
  "silencio largo + re-saludo breve",
  "perfil casi completo + smalltalk",
  "inglés mezclado con español",
  "rechazo u opt-out suave",
];

const MAX_PATHS = Number(process.env.RECRUITMENT_EVAL_MAX_PATHS || 1000);
const MAX_EXPAND = Number(process.env.RECRUITMENT_EVAL_MAX_EXPAND || 40);
const MIN_STEPS = 5;
const MAX_STEPS = 20;

function parseArgs() {
  const out = { outDir: ".temp/recruitment-eval/latest", skipLlm: false };
  for (let i = 2; i < process.argv.length; i += 1) {
    if (process.argv[i] === "--out") out.outDir = process.argv[++i];
    if (process.argv[i] === "--fixture") out.skipLlm = true;
  }
  return out;
}

function validateUserLine(line) {
  const t = line.trim();
  if (!t || t.length > 280) return false;
  if (/^[-*#]|\n-/.test(t)) return false;
  if (t.includes("```")) return false;
  return true;
}

function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + c);
    }
  }
  return dp[m][n];
}

async function genSeeds() {
  const prompt = `Eres generador de datos para pruebas de WhatsApp (reclutamiento riders/almacén México).
Genera exactamente 10 conversaciones semilla. Cada una: array de ${MIN_STEPS}-${MAX_STEPS} mensajes SOLO del candidato (usuario), español WA, cortos.
Escenarios (uno cada uno): ${SCENARIOS.join("; ")}.
Responde JSON: { "seeds": [ { "id": "S1", "scenario": "...", "userTurns": ["...", ...] } ] }`;
  const res = await chatCompletion({
    messages: [{ role: "user", content: prompt }],
    temperature: 0.7,
    max_tokens: 4096,
  });
  const raw = res.choices[0].message.content;
  let parsed;
  try {
    parsed = parseJsonLoose(raw);
  } catch {
    const retry = await chatCompletion({
      messages: [
        { role: "user", content: prompt },
        { role: "assistant", content: raw.slice(0, 1500) },
        { role: "user", content: "Corrige: responde SOLO JSON válido { \"seeds\": [ ... ] } sin markdown." },
      ],
      temperature: 0.2,
      max_tokens: 4096,
    });
    parsed = parseJsonLoose(retry.choices[0].message.content);
  }
  return parsed.seeds ?? parsed;
}

async function branchThree(userTurnsSoFar, lastUser) {
  const prompt = `Contexto: reclutamiento WA México. Historial usuario:
${userTurnsSoFar.map((u, i) => `${i + 1}. ${u}`).join("\n")}

Genera exactamente 3 respuestas DISTINTAS del candidato como siguiente mensaje (muy diferentes entre sí, realistas, sin markdown).
JSON: { "options": ["...", "...", "..."] }`;
  try {
    const res = await chatCompletion({
      messages: [{ role: "user", content: prompt }],
      temperature: 0.85,
      max_tokens: 512,
    });
    const parsed = parseJsonLoose(res.choices[0].message.content);
    return (parsed.options ?? parsed ?? []).filter(validateUserLine);
  } catch {
    return [`ok`, `¿y el proceso?`, `me llamo Luis`].filter(validateUserLine);
  }
}

function fixturePaths() {
  const paths = [];
  const bases = [
    ["hola", "¿cómo va mi proceso?", "Enrique", "García", "gracias"],
    ["buenas", "me llamo Ana López", "¿qué sigue?", "tengo licencia", "ok"],
    ["hey", "¿salario?", "Pedro", "Martínez", "¿y el proceso?"],
  ];
  let id = 0;
  for (const b of bases) {
    for (let len = MIN_STEPS; len <= Math.min(MAX_STEPS, b.length + 2); len += 1) {
      paths.push({ id: `F${id++}`, userTurns: b.slice(0, len) });
      if (paths.length >= MAX_PATHS) return paths;
    }
  }
  while (paths.length < 200) {
    const n = paths.length;
    paths.push({
      id: `F${id++}`,
      userTurns: [
        "hola",
        n % 2 ? "¿cómo voy?" : "¿novedad?",
        ["Enrique", "Carla", "Luis", "María"][n % 4],
        ["Ruiz", "Gómez", "Pérez", "López"][n % 4],
        "listo",
      ].slice(0, MIN_STEPS + (n % 3)),
    });
  }
  return paths.slice(0, MAX_PATHS);
}

async function expandTree(seeds) {
  const paths = [];
  const queue = seeds.map((s) => ({ id: s.id, userTurns: [...s.userTurns] }));

  let expands = 0;
  while (queue.length && paths.length < MAX_PATHS) {
    const node = queue.shift();
    if (node.userTurns.length >= MIN_STEPS) paths.push({ id: `${node.id}-L${node.userTurns.length}`, userTurns: [...node.userTurns] });
    if (paths.length >= MAX_PATHS) break;
    if (node.userTurns.length >= MAX_STEPS) continue;
    if (expands >= MAX_EXPAND) continue;

    const last = node.userTurns[node.userTurns.length - 1];
    expands += 1;
    let options = await branchThree(node.userTurns, last);
    if (options.length < 3) {
      options = [...options, `${last}?`, `ok ${last}`].slice(0, 3);
    }
    const diverse = [];
    for (const opt of options) {
      if (!validateUserLine(opt)) continue;
      if (diverse.some((d) => editDistance(d.toLowerCase(), opt.toLowerCase()) < 4)) continue;
      diverse.push(opt);
    }
    for (let i = 0; i < Math.min(3, diverse.length) && paths.length + queue.length < MAX_PATHS * 2; i += 1) {
      queue.push({
        id: `${node.id}.${i}`,
        userTurns: [...node.userTurns, diverse[i]],
      });
    }
  }
  return paths.slice(0, MAX_PATHS);
}

async function main() {
  const { outDir, skipLlm } = parseArgs();
  mkdirSync(outDir, { recursive: true });

  let seeds;
  let paths;
  if (skipLlm) {
    seeds = [{ id: "FX", scenario: "fixture", userTurns: fixturePaths()[0].userTurns }];
    paths = fixturePaths();
  } else {
    await smokeEvalLlm();
    seeds = await genSeeds();
    seeds = seeds.map((s, i) => ({
      ...s,
      id: s.id ?? `S${i + 1}`,
      userTurns: (s.userTurns ?? []).filter(validateUserLine),
    }));
    paths = await expandTree(seeds);
  }

  writeFileSync(join(outDir, "seeds.json"), JSON.stringify(seeds, null, 2));
  const treeLines = paths.map((p) => JSON.stringify(p));
  writeFileSync(join(outDir, "tree.jsonl"), `${treeLines.join("\n")}\n`);
  console.log(`wrote ${paths.length} paths → ${outDir}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});