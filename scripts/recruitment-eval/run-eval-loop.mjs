#!/usr/bin/env node
/**
 * Usage:
 *   node scripts/recruitment-eval/run-eval-loop.mjs --tier combinatorial --dir .temp/recruitment-eval/comb
 *   node scripts/recruitment-eval/run-eval-loop.mjs --tier both --dir .temp/recruitment-eval/latest
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { judgePath } from "./rules-judge.mjs";
import { judgePathWithLlm } from "./llm-judge.mjs";
import { smokeEvalLlm, evalModel } from "./llm.mjs";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const node = process.execPath;
const LLM_JUDGE_N = Number(process.env.RECRUITMENT_EVAL_LLM_JUDGE_N || 80);

function parseArgs() {
  const out = {
    dir: `.temp/recruitment-eval/run-${Date.now()}`,
    fixture: false,
    maxRounds: 5,
    skipGen: false,
    skipLlmJudge: false,
    tier: "combinatorial",
    humanize: "off",
  };
  for (let i = 2; i < process.argv.length; i += 1) {
    const a = process.argv[i];
    if (a === "--dir") out.dir = process.argv[++i];
    if (a === "--fixture") out.fixture = true;
    if (a === "--max-rounds") out.maxRounds = Number(process.argv[++i]);
    if (a === "--skip-gen") out.skipGen = true;
    if (a === "--skip-llm-judge") out.skipLlmJudge = true;
    if (a === "--tier") out.tier = process.argv[++i];
    if (a === "--humanize") out.humanize = process.argv[++i];
  }
  return out;
}

function runScript(name, args) {
  const p = join(scriptDir, name);
  const r = spawnSync(node, [p, ...args], { stdio: "inherit", cwd: join(scriptDir, "../..") });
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

function pickLlmJudgeIds(results, n) {
  const gold = results.filter((r) => r.gold || String(r.pathId).startsWith("GOLD-"));
  const rest = results.filter((r) => !gold.includes(r));
  const picked = [...gold];
  for (let i = 0; i < rest.length && picked.length < n; i += Math.max(1, Math.floor(rest.length / n))) {
    picked.push(rest[i]);
  }
  return new Set(picked.map((r) => r.pathId));
}

async function judgeRound(dir, round, skipLlmJudge) {
  const resultsPath = join(dir, `round-${round}`, "results.jsonl");
  const preflight = await readJsonl(join(dir, "preflight.jsonl"));
  const preMap = new Map(preflight.map((p) => [p.pathId, p]));
  const results = await readJsonl(resultsPath);
  const judged = [];
  const llmIds = skipLlmJudge ? new Set() : pickLlmJudgeIds(results, LLM_JUDGE_N);
  if (!skipLlmJudge && llmIds.size) {
    await smokeEvalLlm();
  }
  for (const r of results) {
    const harness = { ...(r.harness ?? {}), gold: r.gold };
    const det = judgePath(r.turns, harness);
    let llm = { appropriate: true, reasons: [], severity: "low", skipped: true };
    if (!skipLlmJudge && llmIds.has(r.pathId)) {
      try {
        llm = await judgePathWithLlm(r, preMap.get(r.pathId));
        llm.skipped = false;
      } catch (error) {
        llm = {
          appropriate: true,
          reasons: [error instanceof Error ? error.message : "llm_judge_fail"],
          severity: "low",
          skipped: true,
        };
      }
    }
    const inappropriate = det.length > 0 || llm.appropriate === false;
    judged.push({
      pathId: r.pathId,
      gold: r.gold,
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
    if (j.llm.appropriate === false) {
      byType.llm_inappropriate = (byType.llm_inappropriate ?? 0) + 1;
    }
  }
  const triage = {};
  for (const j of bad) {
    const stage = j.turns[0]?.confirmStage ?? "?";
    triage[stage] = (triage[stage] ?? 0) + 1;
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
    `## First-turn stages (failing paths)`,
    ...Object.entries(triage).map(([k, v]) => `- ${k}: ${v}`),
    ``,
    `## Examples`,
    ...bad.slice(0, 8).map((j, i) => {
      const t = j.turns.find((x) => j.violations.length) ?? j.turns[0];
      return `### ${i + 1} ${j.pathId}\n- U: ${t?.user}\n- R: ${t?.reply}\n- violations: ${JSON.stringify(j.violations)}\n- llm: ${JSON.stringify(j.llm)}`;
    }),
  ].join("\n");
  writeFileSync(join(roundDir, "report.md"), report);
  writeFileSync(
    join(roundDir, "triage.json"),
    JSON.stringify({ byType, triage, bad: bad.length, total: judged.length }, null, 2),
  );
  return { judged, bad: bad.length, total: judged.length, byType };
}

async function main() {
  const opts = parseArgs();
  mkdirSync(opts.dir, { recursive: true });

  const fixtureFlag = opts.fixture ? ["--fixture"] : [];
  if (!opts.skipGen) {
    if (opts.tier === "combinatorial" || opts.tier === "both") {
      runScript("combinatorial-paths.mjs", ["--out", opts.dir]);
    }
    if (opts.tier === "live" || opts.tier === "both") {
      runScript("generate-tree.mjs", ["--out", opts.dir, ...fixtureFlag]);
      runScript("preflight.mjs", [
        "--dir",
        opts.dir,
        "--limit",
        process.env.RECRUITMENT_EVAL_PREFLIGHT_N || "40",
        ...fixtureFlag,
      ]);
    }
    runScript("diversity-sample.mjs", ["--dir", opts.dir, "--n", "200"]);
  }

  const skipLlm = opts.skipLlmJudge || opts.fixture || opts.tier === "combinatorial";
  const roundSummaries = [];
  for (let round = 1; round <= opts.maxRounds; round += 1) {
    runScript("simulate-turn.mjs", [
      "--dir",
      opts.dir,
      "--round",
      String(round),
      "--humanize",
      opts.humanize,
    ]);
    const { bad, total, byType } = await judgeRound(opts.dir, round, skipLlm);
    roundSummaries.push({ round, total, inappropriate: bad, pct: ((bad / total) * 100).toFixed(1), byType });
    if (bad === 0) break;
    console.log(`* Round ${round}: ${bad}/${total} inappropriate — ${JSON.stringify(byType)}`);
  }

  const doc = [
    `# Recruitment eval report`,
    ``,
    `Run dir: \`${opts.dir}\` tier=${opts.tier} humanize=${opts.humanize}`,
    ``,
    `| Ronda | Casos | Inappropriate | % |`,
    `|-------|-------|---------------|---|`,
    ...roundSummaries.map((s) => `| ${s.round} | ${s.total} | ${s.inappropriate} | ${s.pct}% |`),
    ``,
    `## Tipos (última ronda)`,
    ...Object.entries(roundSummaries.at(-1)?.byType ?? {}).map(([k, v]) => `- ${k}: ${v}`),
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
