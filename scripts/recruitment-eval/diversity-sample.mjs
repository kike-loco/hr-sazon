#!/usr/bin/env node
import { createReadStream, writeFileSync, existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { pathFeatures } from "./intents.mjs";

function parseArgs() {
  const out = { dir: ".temp/recruitment-eval/latest", n: 200, extra: [] };
  for (let i = 2; i < process.argv.length; i += 1) {
    if (process.argv[i] === "--dir") out.dir = process.argv[++i];
    if (process.argv[i] === "--n") out.n = Number(process.argv[++i]);
    if (process.argv[i] === "--extra") out.extra.push(process.argv[++i]);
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
  return `${f.intents}|${f.req}|${f.seen}|${f.prof}|${f.thread}`;
}

function distance(a, b) {
  let d = 0;
  if (a.intents !== b.intents) d += 3;
  if (a.req !== b.req) d += 2;
  if (a.seen !== b.seen) d += 2;
  if (a.prof !== b.prof) d += 2;
  if (a.thread !== b.thread) d += 1;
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
  const buckets = new Map();
  for (const item of withFeat) {
    const k = featureKey(item.feat);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(item);
  }
  const keys = [...buckets.keys()];
  const picked = [];
  let round = 0;
  while (picked.length < n && round < 50) {
    for (const k of keys) {
      if (picked.length >= n) break;
      const bucket = buckets.get(k);
      const item = bucket[round];
      if (item) picked.push(item);
    }
    round += 1;
  }
  return picked.slice(0, n).map((x) => x.path);
}

async function main() {
  const { dir, n, extra } = parseArgs();
  const treePath = join(dir, "tree.jsonl");
  const prePath = join(dir, "preflight.jsonl");
  const combPath = join(dir, "combinatorial.jsonl");
  const pools = [];
  if (existsSync(treePath)) pools.push(...(await readJsonl(treePath)));
  if (existsSync(combPath)) pools.push(...(await readJsonl(combPath)));
  for (const e of extra) {
    if (existsSync(e)) pools.push(...(await readJsonl(e)));
  }
  if (!pools.length) throw new Error(`no paths in ${treePath} or ${combPath}`);
  const seenIds = new Set();
  const paths = [];
  for (const p of pools) {
    if (seenIds.has(p.id)) continue;
    seenIds.add(p.id);
    paths.push(p);
  }
  const preflight = existsSync(prePath) ? await readJsonl(prePath) : [];
  const preflightMap = new Map(preflight.map((r) => [r.pathId, r]));
  const gold = paths.filter((p) => p.gold || String(p.id).startsWith("GOLD-"));
  const rest = paths.filter((p) => !gold.includes(p));
  const diverse = selectDiverse(rest, Math.max(0, n - gold.length), preflightMap);
  const sample = [...gold, ...diverse].slice(0, n);
  writeFileSync(join(dir, "sample-200.jsonl"), `${sample.map((p) => JSON.stringify(p)).join("\n")}\n`);
  console.log(`sample ${sample.length} (gold ${gold.length}) → ${join(dir, "sample-200.jsonl")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});