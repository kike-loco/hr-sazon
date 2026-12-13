#!/usr/bin/env node
/**
 * Full eval loop: generate → preflight → sample 200 → simulate → judge → report.
 * Usage:
 *   node scripts/recruitment-eval/run-eval-loop.mjs --dir .temp/recruitment-eval/run-1
 *   node scripts/recruitment-eval/run-eval-loop.mjs --fixture --dir .temp/recruitment-eval/fixture-run
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, existsSync, createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { judgePath } from "./rules-judge.mjs";
import { judgePathWithLlm } from "./llm-judge.mjs";
import { smokeEvalLlm, evalModel } from "./llm.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const node = process.execPath;

function parseArgs() {
  const out = {
    dir: `.temp/recruitment-eval/run-${Date.now()}`,
    fixture: false,
    maxRounds: 5,
    skipGen: false,
    skipLlmJudge: false,
  };
  for (let i = 2; i < process.argv.length; i += 1) {
    const a = process.argv[i];
    if (a === "--dir") out.dir = process.argv[++i];
    if (a === "--fixture") out.fixture = true;
    if (a === "--max-rounds") out.maxRounds = Number(process.argv[++i]);
    if (a === "--skip-gen") out.skipGen = true;
    if (a === "--skip-llm-judge") out.skipLlmJudge = true;
  }
  return out;
}

function runScript(name, args, { noLlmHumanize = false } = {}) {
  const p = join(scriptDir, name);
  const env = { ...process.env };
  if (noLlmHumanize) {
    delete env.FREELLMAPI_UNIFIED_KEY;
    delete env.OPENROUTER_API_KEY;
  }
  const r = spawnSync(node, [p, ...args], { stdio: "inherit", cwd: join(scriptDir, "../.."), env });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

async function readJsonl(path) {
  const rows = [];
  if (!existsSync(path)) return rows;
  const rl = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const line of rl) {
    if (line.trim()) rows.push(JSON.parse(line));
  }
  return rows;
}

async function judgeRound(dir, round, skipLlmJudge, fixture) {
  const resultsPath = join(dir, `round-${round}`, "results.jsonl");
  const preflight = await readJsonl(join(dir, "preflight.jsonl"));
  const preMap = new Map(preflight.map((p) => [p.pathId, p]));
  const results = await readJsonl(resultsPath);
  const judged = [];
  if (!skipLlmJudge && !fixture) {
    await smokeEvalLlm();
  }
  for (const r of results) {
    const det = judgePath(r.turns);
    let llm = { appropriate: true, reasons: [], severity: "low" };
    if (!skipLlmJudge && !fixture) {
      try {
        llm = await judgePathWithLlm(r, preMap.get(r.pathId));
      } catch (error) {
        llm = { appropriate: false, reasons: [error instanceof Error ? error.message : "llm_judge_fail"], severity: "medium" };
      }
    }
    const inappropriate = det.length > 0 || !llm.appropriate;
    judged.push({
      pathId: r.pathId,
      inappropriate,
      violations: det,
      llm,
      turns: r.turns,
    });
  }
  const roundDir = join(dir, `round-${round}`);
  writeFileSync(join(roundDir, "judged.jsonl"), `${judged.map((j) => JSON.stringify(j)).join("\n")}\n`);

  const bad = judged.filter((j) => j.inappropriate);
  const byType = {};
  for (const j of bad) {
    for (const v of j.violations) byType[v.type] = (byType[v.type] ?? 0) + 1;
  }
  const report = [
    `# Round ${round} report`,
    ``,
    `Model judge: ${evalModel()}`,
    `Cases: ${judged.length}`,
    `Inappropriate: ${bad.length} (${((bad.length / judged.length) * 100).toFixed(1)}%)`,
    ``,
    `## Violation types`,
    ...Object.entries(byType).map(([k, v]) => `- ${k}: ${v}`),
    ``,
    `## Examples`,
    ...bad.slice(0, 5).map((j, i) => {
      const t = j.turns[0];
      return `### ${i + 1} ${j.pathId}\n- U: ${t?.user}\n- R: ${t?.reply}\n- violations: ${JSON.stringify(j.violations)}`;
    }),
  ].join("\n");
  writeFileSync(join(roundDir, "report.md"), report);
  return { judged, bad: bad.length, total: judged.length };
}

async function main() {
  const opts = parseArgs();
  mkdirSync(opts.dir, { recursive: true });

  const fixtureFlag = opts.fixture ? ["--fixture"] : [];
  if (!opts.skipGen) {
    runScript("generate-tree.mjs", ["--out", opts.dir, ...fixtureFlag]);
    runScript("preflight.mjs", ["--dir", opts.dir, ...fixtureFlag]);
    runScript("diversity-sample.mjs", ["--dir", opts.dir, "--n", "200"]);
  }

  const roundSummaries = [];
  for (let round = 1; round <= opts.maxRounds; round += 1) {
    runScript("simulate-turn.mjs", ["--dir", opts.dir, "--round", String(round)], { noLlmHumanize: true });
    const { bad, total } = await judgeRound(opts.dir, round, opts.skipLlmJudge || opts.fixture, opts.fixture);
    roundSummaries.push({ round, total, inappropriate: bad, pct: ((bad / total) * 100).toFixed(1) });
    if (bad === 0) break;
    if (round === 1) {
      console.log("* Round 1 complete — apply code fixes manually between rounds if needed");
    }
  }

  const doc = [
    `# Recruitment eval report`,
    ``,
    `Run dir: \`${opts.dir}\``,
    ``,
    `| Ronda | Casos | Inappropriate | % |`,
    `|-------|-------|---------------|---|`,
    ...roundSummaries.map((s) => `| ${s.round} | ${s.total} | ${s.inappropriate} | ${s.pct}% |`),
    ``,
    `Fixes ronda 1: single-token firstName, awaiting=missing en extract, anti-repeat ask.`,
  ].join("\n");
  writeFileSync(join(opts.dir, "FINAL.md"), doc);
  const docsPath = join(scriptDir, "../../docs/recruitment-eval-report.md");
  writeFileSync(docsPath, doc);
  console.log(`done → ${docsPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});