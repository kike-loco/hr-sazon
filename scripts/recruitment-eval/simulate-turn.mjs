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
  };
  for (let i = 2; i < process.argv.length; i += 1) {
    if (process.argv[i] === "--dir") out.dir = process.argv[++i];
    if (process.argv[i] === "--round") out.round = Number(process.argv[++i]);
    if (process.argv[i] === "--sample") out.sample = process.argv[++i];
    if (process.argv[i] === "--http") out.http = true;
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

async function runPath(pathDef) {
  let profile = { attempts: {} };
  const messages = [];
  const turns = [];
  const requiredFields = ["firstName", "lastName"];
  const seenRequiredFields = ["firstName", "lastName"];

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
    const missing = missingRequired(state.profile ?? profile, requiredFields);
    messages.push({ role: "assistant", body: reply, at: new Date().toISOString() });
    profile = state.profile ?? profile;
    turns.push({
      user: userText,
      reply,
      confirmStage: state.confirmStage,
      missing,
      profileSnapshot: { ...profile },
    });
  }
  return { pathId: pathDef.id, turns, profile };
}

async function main() {
  const { dir, round, sample } = parseArgs();
  const samplePath = join(dir, sample);
  if (!existsSync(samplePath)) throw new Error(`missing ${samplePath}`);
  const paths = await readJsonl(samplePath);
  const roundDir = join(dir, `round-${round}`);
  mkdirSync(roundDir, { recursive: true });

  const results = [];
  for (const p of paths) {
    results.push(await runPath(p));
    process.stderr.write(".");
  }
  process.stderr.write("\n");
  writeFileSync(
    join(roundDir, "results.jsonl"),
    `${results.map((r) => JSON.stringify(r)).join("\n")}\n`,
  );
  console.log(`simulated ${results.length} → ${join(roundDir, "results.jsonl")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});