#!/usr/bin/env node
import { createReadStream, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const agentGraph = pathToFileURL(join(root, "services/agent/src/inbound-graph.ts")).href;
const runsUrl = pathToFileURL(join(root, "services/agent/src/runs.ts")).href;
const screeningUrl = pathToFileURL(join(root, "packages/screening/src/engine.ts")).href;

const { runInboundMessage } = await import(agentGraph);
const { createRunId } = await import(runsUrl);
const { missingRequired } = await import(screeningUrl);

function parseArgs() {
  const out = {
    dir: ".temp/recruitment-eval/latest",
    round: 1,
    sample: "sample-200.jsonl",
    http: false,
    humanize: "off",
  };
  for (let i = 2; i < process.argv.length; i += 1) {
    if (process.argv[i] === "--dir") out.dir = process.argv[++i];
    if (process.argv[i] === "--round") out.round = Number(process.argv[++i]);
    if (process.argv[i] === "--sample") out.sample = process.argv[++i];
    if (process.argv[i] === "--http") out.http = true;
    if (process.argv[i] === "--humanize") out.humanize = process.argv[++i];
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

function cloneProfile(p) {
  return JSON.parse(JSON.stringify(p ?? { attempts: {} }));
}

function withHumanize(on, fn) {
  const savedU = process.env.FREELLMAPI_UNIFIED_KEY;
  const savedO = process.env.OPENROUTER_API_KEY;
  if (!on) {
    delete process.env.FREELLMAPI_UNIFIED_KEY;
    delete process.env.OPENROUTER_API_KEY;
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (savedU !== undefined) process.env.FREELLMAPI_UNIFIED_KEY = savedU;
      else delete process.env.FREELLMAPI_UNIFIED_KEY;
      if (savedO !== undefined) process.env.OPENROUTER_API_KEY = savedO;
      else delete process.env.OPENROUTER_API_KEY;
    });
}

async function runPath(pathDef, useHumanize) {
  const harness = pathDef.harness ?? {};
  let profile = cloneProfile(harness.initialProfile ?? { attempts: {} });
  const messages = [...(harness.messagesSeed ?? [])];
  const turns = [];
  const requiredFields = harness.requiredFields ?? ["firstName", "lastName"];
  let seenRequiredFields = [...(harness.seenRequiredFields ?? ["firstName", "lastName"])];

  return withHumanize(useHumanize, async () => {
    for (const userText of pathDef.userTurns) {
      const at = new Date().toISOString();
      messages.push({ role: "user", body: userText, at });
      const state = await runInboundMessage({
        runId: createRunId(),
        text: userText,
        channel: "whatsapp",
        profile,
        messages,
        requiredFields,
        seenRequiredFields,
        cadenceSalt: 17,
      });
      const reply = state.reply ?? "";
      const missing = missingRequired(state.profile ?? profile, requiredFields, state.cvUrl);
      messages.push({ role: "assistant", body: reply, at: new Date().toISOString() });
      profile = cloneProfile(state.profile ?? profile);
      if (state.seenRequiredFieldsNext) seenRequiredFields = [...state.seenRequiredFieldsNext];
      turns.push({
        user: userText,
        reply,
        confirmStage: state.confirmStage,
        missing,
        extractedFields: state.extractedFields ?? [],
        profileSnapshot: cloneProfile(profile),
      });
    }
    return {
      pathId: pathDef.id,
      gold: pathDef.gold,
      harness,
      humanize: useHumanize,
      turns,
      profile,
    };
  });
}

function pickHumanizeIds(paths, mode) {
  if (mode === "on") return new Set(paths.map((p) => p.id));
  if (mode !== "subset") return new Set();
  const n = Math.min(30, paths.length);
  const ids = [];
  for (let i = 0; i < paths.length && ids.length < n; i += 7) ids.push(paths[i].id);
  while (ids.length < n) ids.push(paths[ids.length % paths.length].id);
  return new Set(ids);
}

async function main() {
  const { dir, round, sample, humanize } = parseArgs();
  const samplePath = join(dir, sample);
  if (!existsSync(samplePath)) throw new Error(`missing ${samplePath}`);
  const paths = await readJsonl(samplePath);
  const roundDir = join(dir, `round-${round}`);
  mkdirSync(roundDir, { recursive: true });
  const humanizeIds = pickHumanizeIds(paths, humanize);

  const results = [];
  for (const p of paths) {
    results.push(await runPath(p, humanizeIds.has(p.id)));
    process.stderr.write(".");
  }
  process.stderr.write("\n");
  writeFileSync(
    join(roundDir, "results.jsonl"),
    `${results.map((r) => JSON.stringify(r)).join("\n")}\n`,
  );
  writeFileSync(join(roundDir, "humanize-ids.json"), JSON.stringify([...humanizeIds], null, 2));
  console.log(`simulated ${results.length} (humanize ${humanizeIds.size}) → ${join(roundDir, "results.jsonl")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
