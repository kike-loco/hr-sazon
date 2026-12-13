#!/usr/bin/env node
import { createReadStream, mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { chatCompletion, parseJsonLoose, smokeEvalLlm } from "./llm.mjs";

function parseArgs() {
  const out = { dir: ".temp/recruitment-eval/latest", limit: 400, skipLlm: false };
  for (let i = 2; i < process.argv.length; i += 1) {
    if (process.argv[i] === "--dir") out.dir = process.argv[++i];
    if (process.argv[i] === "--limit") out.limit = Number(process.argv[++i]);
    if (process.argv[i] === "--fixture") out.skipLlm = true;
  }
  return out;
}

async function readJsonl(path, limit) {
  if (!existsSync(path)) return [];
  const rows = [];
  const rl = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.trim()) continue;
    rows.push(JSON.parse(line));
    if (rows.length >= limit) break;
  }
  return rows;
}

async function preflightOne(path) {
  const prompt = `Vacante: repartidor/almacén Grupo Sazón (MX). Solo mensajes del candidato:
${path.userTurns.map((u, i) => `${i + 1}. ${u}`).join("\n")}

Escribe el guion de referencia de Nuria (reclutadora WA): un mensaje corto por turno, tono humano, una intención por turno.
Marca degenerado si hay loop de nombre, ignora estatus con gaps, o respuestas incoherentes.
JSON: { "referenceReplies": ["..."], "degenerate": boolean, "flags": string[] }`;
  try {
    const res = await chatCompletion({
      messages: [{ role: "user", content: prompt }],
      temperature: 0.1,
      max_tokens: 1024,
    });
    const parsed = parseJsonLoose(res.choices[0].message.content);
    return {
      pathId: path.id,
      referenceReplies: parsed.referenceReplies ?? [],
      preflight_flag: Boolean(parsed.degenerate),
      flags: parsed.flags ?? [],
    };
  } catch (error) {
    return {
      pathId: path.id,
      referenceReplies: [],
      preflight_flag: false,
      flags: ["parse_fail"],
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function main() {
  const { dir, limit, skipLlm } = parseArgs();
  const treePath = join(dir, "tree.jsonl");
  const paths = await readJsonl(treePath, limit);
  if (!paths.length) throw new Error(`no paths in ${treePath}`);

  const out = [];
  if (skipLlm) {
    for (const p of paths) {
      out.push({ pathId: p.id, referenceReplies: [], preflight_flag: false, flags: [] });
    }
  } else {
    await smokeEvalLlm();
    for (const p of paths) {
      out.push(await preflightOne(p));
      process.stderr.write(".");
    }
    process.stderr.write("\n");
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "preflight.jsonl"), `${out.map((r) => JSON.stringify(r)).join("\n")}\n`);
  console.log(`preflight ${out.length} → ${join(dir, "preflight.jsonl")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});