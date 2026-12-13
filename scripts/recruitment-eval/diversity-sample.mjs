#!/usr/bin/env node
import { createReadStream, writeFileSync, existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { pathFeatures } from "./intents.mjs";

function parseArgs() {
  const out = { dir: ".temp/recruitment-eval/latest", n: 200 };
  for (let i = 2; i < process.argv.length; i += 1) {
    if (process.argv[i] === "--dir") out.dir = process.argv[++i];
    if (process.argv[i] === "--n") out.n = Number(process.argv[++i]);
  }
  return out;
}

async function readJsonl(path) {
  const rows = [];
  const rl = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const line of rl) {
    if (line.trim()) rows.push(JSON.parse(line));
  }
  return rows;
}

function featureKey(f) {
  return `${f.intents}|${f.len}|${f.hasName}|${f.hasStatus}|${f.hasSalary}`;
}

function distance(a, b) {
  let d = 0;
  if (a.intents !== b.intents) d += 3;
  if (a.len !== b.len) d += 1;
  if (a.hasName !== b.hasName) d += 1;
  if (a.hasStatus !== b.hasStatus) d += 1;
  if (a.hasSalary !== b.hasSalary) d += 1;
  if (a.firstHash !== b.firstHash) d += 1;
  return d;
}

function selectDiverse(paths, n, preflightMap) {
  const withFeat = paths.map((p) => ({
    path: p,
    feat: pathFeatures(p),
    flag: preflightMap.get(p.id)?.preflight_flag ?? false,
  }));
  withFeat.sort((a, b) => Number(b.flag) - Number(a.flag));
  const picked = [];
  const keys = new Set();
  for (const item of withFeat) {
    if (picked.length >= n) break;
    const k = featureKey(item.feat);
    if (keys.has(k) && picked.length < n * 0.7) continue;
    const minDist = picked.length
      ? Math.min(...picked.map((x) => distance(x.feat, item.feat)))
      : 99;
    if (picked.length < 30 || minDist >= 1 || keys.size < n / 2) {
      picked.push(item);
      keys.add(k);
    }
  }
  let i = 0;
  while (picked.length < n && i < withFeat.length) {
    if (!picked.includes(withFeat[i])) picked.push(withFeat[i]);
    i += 1;
  }
  return picked.slice(0, n).map((x) => x.path);
}

async function main() {
  const { dir, n } = parseArgs();
  const treePath = join(dir, "tree.jsonl");
  const prePath = join(dir, "preflight.jsonl");
  if (!existsSync(treePath)) throw new Error(`missing ${treePath}`);
  const paths = await readJsonl(treePath);
  const preflight = existsSync(prePath) ? await readJsonl(prePath) : [];
  const preflightMap = new Map(preflight.map((r) => [r.pathId, r]));
  const sample = selectDiverse(paths, n, preflightMap);
  writeFileSync(join(dir, "sample-200.jsonl"), `${sample.map((p) => JSON.stringify(p)).join("\n")}\n`);
  console.log(`sample ${sample.length} → ${join(dir, "sample-200.jsonl")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});