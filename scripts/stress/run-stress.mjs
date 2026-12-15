#!/usr/bin/env node
/**
 * Escalating stress for HR Assist UI + API.
 * Samples Docker stats on oracle via SSH; finds failure point; proposes
 * mem/cpu limits proportional to peak demand at that point.
 *
 *   node scripts/stress/run-stress.mjs
 *   APPLY=1 node scripts/stress/run-stress.mjs   # write compose + docker update
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const BASE = (process.env.BASE_URL || "https://hr-sazon.raggen.ai").replace(/\/$/, "");
const OUT = join(process.cwd(), process.env.STRESS_OUT || ".temp/stress");
const LOCAL_STATS = process.env.LOCAL_STATS === "1";
const SSH_KEY = process.env.ORACLE_SSH_KEY
  || `${process.env.HOME}/.cursor/skills/oracle-vm/ssh/oci-a1.key`;
const SSH_HOST = process.env.ORACLE_SSH || "ubuntu@163.192.154.69";
const HR_NAMES = [
  "Sazon-HR",
  "sazon-hr-api",
  "sazon-hr-langgraph",
  "sazon-hr-wa",
  "sazon-hr-dgraph",
  "sazon-hr-dgraph-zero",
];
const COMPOSE_SERVICE = {
  "Sazon-HR": "web",
  "sazon-hr-api": "api",
  "sazon-hr-langgraph": "langgraph",
  "sazon-hr-wa": "wa",
  "sazon-hr-dgraph": "dgraph",
  "sazon-hr-dgraph-zero": "dgraph-zero",
};

/** Keep HR stack within host headroom (other apps share 12 GiB). */
const MEM_BUDGET_MB = Number(process.env.HR_MEM_BUDGET_MB || 3600);
const CPU_BUDGET = Number(process.env.HR_CPU_BUDGET || 1.6); // of 2 OCPU
const FAIL_ERR_RATE = Number(process.env.FAIL_ERR_RATE || 0.08);
const FAIL_P95_MS = Number(process.env.FAIL_P95_MS || 8000);
const FAIL_TIMEOUT_MS = Number(process.env.REQ_TIMEOUT_MS || 12000);
const STAGE_MS = Number(process.env.STAGE_MS || 25000);
const CONCURRENCY_STEPS = (process.env.CONCURRENCY || "2,4,8,12,16,24,32,48")
  .split(",")
  .map((n) => Number(n.trim()))
  .filter((n) => n > 0);

const UI_PATHS = [
  "/",
  "/login",
  "/candidatos",
  "/jobs",
  "/conversaciones",
  "/chat",
  "/perfil",
  "/calendario",
  "/prefills",
  "/settings",
  "/graph",
];

const API_GETS = [
  "/api/session",
  "/api/candidates",
  "/api/jobs",
  "/api/prefills",
  "/api/wa/status",
  "/api/calendar/upcoming",
  "/api/perfil",
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

function runLocal(cmd, timeoutMs = 20000) {
  const r = spawnSync("bash", ["-lc", cmd], {
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 4 * 1024 * 1024,
  });
  return { code: r.status ?? 1, out: r.stdout || "", err: r.stderr || "", error: r.error };
}

function ssh(cmd, timeoutMs = 20000) {
  if (LOCAL_STATS) return runLocal(cmd, timeoutMs);
  const r = spawnSync(
    "ssh",
    [
      "-i", SSH_KEY,
      "-o", "BatchMode=yes",
      "-o", "ConnectTimeout=12",
      "-o", "StrictHostKeyChecking=accept-new",
      SSH_HOST,
      cmd,
    ],
    { encoding: "utf8", timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 },
  );
  if (r.error) throw r.error;
  return { code: r.status ?? 1, out: r.stdout || "", err: r.stderr || "" };
}

function mintCookie() {
  // Keep escaping simple: single-quoted remote -e payload.
  const script = [
    "docker exec Sazon-HR node -e ",
    "\"const {createHmac}=require('crypto');",
    "const secret=process.env.SESSION_SECRET||'sazon-session';",
    "const session={uid:'LkEuV5hfo4Wc7Pr804NR7MyByRF2',email:'enry1375@gmail.com',name:'Enrique',organizationId:'hr-challenge',role:'reclutador'};",
    "const payload=Buffer.from(JSON.stringify(session),'utf8').toString('base64').replace(/\\\\+/g,'-').replace(/\\\\//g,'_').replace(/=+$/,'');",
    "const mac=createHmac('sha256',secret).update(payload).digest('hex');",
    "process.stdout.write(payload+'.'+mac);\"",
  ].join("");
  const { code, out, err } = ssh(script);
  if (code !== 0 || !out.trim()) {
    throw new Error(`mint cookie failed: ${err || out}`);
  }
  return out.trim().replace(/\s+/g, "");
}

function sampleStats() {
  // JSON from the host — avoids SSH/grep quoting issues.
  const py = `python3 - <<'PY'
import json, subprocess, re
names = ${JSON.stringify(HR_NAMES)}
raw = subprocess.check_output(["docker","stats","--no-stream","--format","{{.Name}}\\t{{.CPUPerc}}\\t{{.MemUsage}}\\t{{.MemPerc}}\\t{{.PIDs}}"], text=True)
containers = {}
def mb(s):
    s = s.strip()
    m = re.match(r"([\\d.]+)\\s*([KMGT])i?B", s, re.I)
    if not m: return 0.0
    n = float(m.group(1)); u = m.group(2).upper()
    return n*1024 if u=="G" else n if u=="M" else n/1024 if u=="K" else n/(1024*1024)
for line in raw.splitlines():
    parts = line.split("\\t")
    if len(parts) < 5: continue
    name, cpu, mem, mp, pids = parts[:5]
    if name not in names: continue
    used, lim = [x.strip() for x in mem.split("/", 1)]
    containers[name] = {
        "cpuPct": float(cpu.replace("%","") or 0),
        "memUsedMb": mb(used),
        "memLimitMb": mb(lim),
        "memPct": float(mp.replace("%","") or 0),
        "pids": int(float(pids or 0)),
    }
free = subprocess.check_output(["free","-b"], text=True).splitlines()
mem = free[1].split(); swap = free[2].split()
ps = subprocess.check_output(["docker","ps","--format","{{.Names}} {{.Status}}"], text=True)
restarts = [ln.strip() for ln in ps.splitlines() if any(x in ln for x in names) and re.search(r"Restarting|unhealthy|OOM", ln, re.I)]
print(json.dumps({"containers": containers, "host": {
  "memTotalMb": int(int(mem[1])/(1024*1024)),
  "memUsedMb": int(int(mem[2])/(1024*1024)),
  "memAvailMb": int(int(mem[6])/(1024*1024)),
  "swapTotalMb": int(int(swap[1])/(1024*1024)),
  "swapUsedMb": int(int(swap[2])/(1024*1024)),
}, "restarts": restarts}))
PY`
  const { code, out, err } = ssh(py, 45000);
  if (code !== 0) {
    return { containers: {}, host: {}, restarts: [], sampleError: (err || out).slice(0, 300) };
  }
  try {
    const parsed = JSON.parse(out.trim().split("\n").filter(Boolean).pop());
    return { ...parsed, at: new Date().toISOString() };
  } catch (e) {
    return { containers: {}, host: {}, restarts: [], sampleError: String(e) + " " + out.slice(0, 200) };
  }
}

function parseMemToMb(s) {
  const t = String(s || "").trim();
  const m = t.match(/^([\d.]+)\s*([KMGT])i?B$/i);
  if (!m) return 0;
  const n = Number(m[1]);
  const u = m[2].toUpperCase();
  if (u === "G") return n * 1024;
  if (u === "M") return n;
  if (u === "K") return n / 1024;
  return n / (1024 * 1024);
}

function bytesToMb(n) {
  if (!n || Number.isNaN(n)) return 0;
  return Math.round(n / (1024 * 1024));
}

function pickTarget(candidateIds) {
  const r = Math.random();
  if (r < 0.42) {
    return { kind: "ui", path: UI_PATHS[Math.floor(Math.random() * UI_PATHS.length)] };
  }
  if (r < 0.88) {
    let path = API_GETS[Math.floor(Math.random() * API_GETS.length)];
    if (path === "/api/candidates" && candidateIds.length && Math.random() < 0.45) {
      const id = candidateIds[Math.floor(Math.random() * candidateIds.length)];
      path = `/api/candidates/${id}`;
    }
    return { kind: "api", path };
  }
  // Light write pressure (board mutations) — keep rare.
  if (candidateIds.length && Math.random() < 0.5) {
    const id = candidateIds[Math.floor(Math.random() * candidateIds.length)];
    return {
      kind: "write",
      path: `/api/candidates/${id}`,
      method: "PATCH",
      body: { notes: `stress ${Date.now()}` },
    };
  }
  return { kind: "api", path: "/api/jobs" };
}

async function oneRequest(cookie, candidateIds) {
  const t = pickTarget(candidateIds);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FAIL_TIMEOUT_MS);
  const started = Date.now();
  try {
    const headers = { cookie: `hr_session=${cookie}`, accept: "*/*" };
    if (t.body) headers["content-type"] = "application/json";
    const res = await fetch(`${BASE}${t.path}`, {
      method: t.method || "GET",
      headers,
      body: t.body ? JSON.stringify(t.body) : undefined,
      signal: ctrl.signal,
      redirect: "manual",
    });
    // Drain body so connections close cleanly.
    await res.arrayBuffer().catch(() => {});
    const ms = Date.now() - started;
    // Capacity failures only: 5xx / empty. 4xx is app logic, not overload.
    const ok = res.status > 0 && res.status < 500;
    return { ok, status: res.status, ms, path: t.path, kind: t.kind };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      ms: Date.now() - started,
      path: t.path,
      kind: t.kind,
      err: String(e?.name || e),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runStage(cookie, candidateIds, concurrency, durationMs) {
  const results = [];
  const peaks = Object.fromEntries(HR_NAMES.map((n) => [n, { cpuPct: 0, memUsedMb: 0, memPct: 0 }]));
  let hostMinAvail = Infinity;
  let unhealthy = [];
  let stop = false;
  const end = Date.now() + durationMs;

  const sampler = (async () => {
    while (!stop) {
      try {
        const snap = sampleStats();
        for (const name of HR_NAMES) {
          const c = snap.containers[name];
          if (!c) continue;
          peaks[name].cpuPct = Math.max(peaks[name].cpuPct, c.cpuPct);
          peaks[name].memUsedMb = Math.max(peaks[name].memUsedMb, c.memUsedMb);
          peaks[name].memPct = Math.max(peaks[name].memPct, c.memPct);
        }
        if (snap.host.memAvailMb) {
          hostMinAvail = Math.min(hostMinAvail, snap.host.memAvailMb);
        }
        if (snap.restarts.length) unhealthy = snap.restarts;
      } catch {
        /* ignore transient ssh */
      }
      await sleep(2500);
    }
  })();

  const workers = Array.from({ length: concurrency }, async () => {
    while (Date.now() < end) {
      results.push(await oneRequest(cookie, candidateIds));
    }
  });
  await Promise.all(workers);
  stop = true;
  await sampler;

  const lat = results.map((r) => r.ms).sort((a, b) => a - b);
  const errors = results.filter((r) => !r.ok);
  const byPath = {};
  for (const r of results) {
    byPath[r.path] ??= { n: 0, err: 0, ms: [] };
    byPath[r.path].n += 1;
    byPath[r.path].ms.push(r.ms);
    if (!r.ok) byPath[r.path].err += 1;
  }
  const errRate = results.length ? errors.length / results.length : 1;
  const p95 = percentile(lat, 95);
  const memHot = Object.entries(peaks)
    .filter(([, p]) => p.memPct >= 97)
    .map(([name, p]) => `${name}:${p.memPct.toFixed(0)}%`);
  const failed = errRate >= FAIL_ERR_RATE
    || p95 >= FAIL_P95_MS
    || unhealthy.length > 0
    || hostMinAvail < 250
    || memHot.length > 0;

  return {
    concurrency,
    durationMs,
    n: results.length,
    rps: results.length / (durationMs / 1000),
    errRate,
    p50: percentile(lat, 50),
    p95,
    p99: percentile(lat, 99),
    statusCounts: results.reduce((acc, r) => {
      acc[r.status] = (acc[r.status] || 0) + 1;
      return acc;
    }, {}),
    byPath: Object.fromEntries(
      Object.entries(byPath).map(([path, v]) => {
        const ms = v.ms.sort((a, b) => a - b);
        return [path, { n: v.n, err: v.err, p95: percentile(ms, 95) }];
      }),
    ),
    peaks,
    hostMinAvailMb: hostMinAvail === Infinity ? null : hostMinAvail,
    unhealthy,
    memHot,
    failed,
    failReasons: [
      errRate >= FAIL_ERR_RATE ? `errRate=${(errRate * 100).toFixed(1)}%` : null,
      p95 >= FAIL_P95_MS ? `p95=${p95}ms` : null,
      unhealthy.length ? `unhealthy=${unhealthy.join(";")}` : null,
      hostMinAvail < 250 ? `hostAvail=${hostMinAvail}MB` : null,
      memHot.length ? `memHot=${memHot.join(",")}` : null,
    ].filter(Boolean),
  };
}

function rebalanceFromPeaks(peaks) {
  const floors = {
    "Sazon-HR": 256,
    "sazon-hr-api": 128,
    "sazon-hr-langgraph": 384,
    "sazon-hr-wa": 256,
    "sazon-hr-dgraph": 768,
    "sazon-hr-dgraph-zero": 192,
  };
  /** Target steady utilization at the failure-point workload. */
  const TARGET_UTIL = 0.75;
  const demandMem = {};
  const demandCpu = {};
  let sumMem = 0;
  let sumCpu = 0;
  for (const name of HR_NAMES) {
    const p = peaks[name] || { memUsedMb: floors[name], cpuPct: 5, memPct: 50 };
    const used = Math.max(1, p.memUsedMb || floors[name] * 0.5);
    // Size so the same peak sits at ~75% of the new limit (balances at failure point).
    demandMem[name] = Math.max(floors[name], Math.ceil(used / TARGET_UTIL));
    // CPU demand from peak % of host; floor so idle services keep a slice.
    demandCpu[name] = Math.max(0.08, (p.cpuPct || 1) / 100);
    sumMem += demandMem[name];
    sumCpu += demandCpu[name];
  }
  const mem = {};
  const cpus = {};
  for (const name of HR_NAMES) {
    mem[name] = Math.max(floors[name], Math.round(MEM_BUDGET_MB * (demandMem[name] / sumMem)));
    cpus[name] = Math.max(0.1, Math.round((CPU_BUDGET * (demandCpu[name] / sumCpu)) * 100) / 100);
  }
  let allocated = Object.values(mem).reduce((a, b) => a + b, 0);
  if (allocated !== MEM_BUDGET_MB) {
    const biggest = HR_NAMES.slice().sort((a, b) => mem[b] - mem[a])[0];
    mem[biggest] += MEM_BUDGET_MB - allocated;
  }
  return {
    memMb: mem,
    cpus,
    demandMem,
    demandCpu,
    budgetMb: MEM_BUDGET_MB,
    cpuBudget: CPU_BUDGET,
    targetUtil: TARGET_UTIL,
  };
}

function applyDockerLimits(plan) {
  const results = [];
  for (const name of HR_NAMES) {
    const mb = plan.memMb[name];
    const cpu = plan.cpus[name];
    const heapHint = name === "sazon-hr-langgraph"
      ? Math.max(256, mb - 128)
      : name === "sazon-hr-wa"
        ? Math.max(192, mb - 96)
        : null;
    const cmd = `docker update --memory=${mb}m --memory-swap=${mb}m --cpus=${cpu} ${name}`;
    const { code, out, err } = ssh(cmd, 30000);
    results.push({ name, mb, cpu, ok: code === 0, out: (out || err).trim(), heapHint });
  }
  return results;
}

function patchComposeLimits(plan) {
  const root = process.cwd();
  const basePath = join(root, "docker-compose.yml");
  const prodPath = join(root, "docker-compose.prod.yml");
  let base = readFileSync(basePath, "utf8");
  let prod = readFileSync(prodPath, "utf8");

  const setServiceLimit = (text, service, memMb, cpus) => {
    // Replace first mem_limit under the service block — fragile but scoped.
    const re = new RegExp(
      `(^  ${service}:[\\s\\S]*?mem_limit:\\s*)\\d+m`,
      "m",
    );
    if (!re.test(text)) return text;
    let next = text.replace(re, `$1${memMb}m`);
    // cpus: insert or replace within service if present
    const cpuRe = new RegExp(`(^  ${service}:[\\s\\S]*?)(^    cpus:\\s*)[\\d.]+`, "m");
    if (cpuRe.test(next)) {
      next = next.replace(cpuRe, `$1$2${cpus}`);
    } else {
      next = next.replace(
        new RegExp(`(^  ${service}:[\\s\\S]*?mem_limit:\\s*${memMb}m)`, "m"),
        `$1\n    cpus: ${cpus}`,
      );
    }
    return next;
  };

  for (const name of HR_NAMES) {
    const svc = COMPOSE_SERVICE[name];
    const mb = plan.memMb[name];
    const cpu = plan.cpus[name];
    base = setServiceLimit(base, svc, mb, cpu);
    // prod only overrides some services
    if (["dgraph-zero", "dgraph", "langgraph", "wa"].includes(svc)) {
      prod = setServiceLimit(prod, svc, mb, cpu);
    }
  }

  // NODE_OPTIONS heap for langgraph / wa in prod
  const lgHeap = Math.max(256, plan.memMb["sazon-hr-langgraph"] - 128);
  const waHeap = Math.max(192, plan.memMb["sazon-hr-wa"] - 96);
  prod = prod.replace(
    /NODE_OPTIONS: "--max-old-space-size=\d+"/,
    `NODE_OPTIONS: "--max-old-space-size=${lgHeap}"`,
  );
  if (/NODE_OPTIONS: \$\{WA_NODE_OPTIONS:---max-old-space-size=\d+\}/.test(prod)) {
    prod = prod.replace(
      /NODE_OPTIONS: \$\{WA_NODE_OPTIONS:---max-old-space-size=\d+\}/,
      `NODE_OPTIONS: \${WA_NODE_OPTIONS:---max-old-space-size=${waHeap}}`,
    );
  }

  writeFileSync(basePath, base);
  writeFileSync(prodPath, prod);
  return { lgHeap, waHeap };
}

async function bootstrapCandidates(cookie) {
  const headers = { cookie: `hr_session=${cookie}`, accept: "application/json" };
  const res = await fetch(`${BASE}/api/candidates`, { headers });
  const json = await res.json().catch(() => ({}));
  const list = json.candidates || [];
  return list.slice(0, 40).map((c) => c.id).filter(Boolean);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  console.log("mint session…");
  const cookie = process.env.HR_SESSION || mintCookie();
  console.log("list candidates…");
  const candidateIds = await bootstrapCandidates(cookie);
  console.log(`candidates cached: ${candidateIds.length}`);

  const idle = sampleStats();
  const stages = [];
  let lastStable = null;
  let firstFail = null;

  for (const concurrency of CONCURRENCY_STEPS) {
    console.log(`\n=== concurrency ${concurrency} (${STAGE_MS}ms) ===`);
    const stage = await runStage(cookie, candidateIds, concurrency, STAGE_MS);
    stages.push(stage);
    console.log(
      `n=${stage.n} rps=${stage.rps.toFixed(1)} err=${(stage.errRate * 100).toFixed(1)}% p95=${stage.p95}ms fail=${stage.failed} ${stage.failReasons.join(" ")}`,
    );
    for (const name of HR_NAMES) {
      const p = stage.peaks[name];
      console.log(`  ${name}: cpu=${p.cpuPct.toFixed(1)}% mem=${p.memUsedMb.toFixed(0)}MB (${p.memPct.toFixed(0)}%)`);
    }
    if (!stage.failed) lastStable = stage;
    else {
      firstFail = stage;
      break;
    }
  }

  const peakSource = firstFail || lastStable || stages[stages.length - 1];
  const plan = rebalanceFromPeaks(peakSource.peaks);

  const report = {
    at: new Date().toISOString(),
    base: BASE,
    thresholds: { FAIL_ERR_RATE, FAIL_P95_MS, FAIL_TIMEOUT_MS, STAGE_MS },
    idle,
    stages,
    lastStableConcurrency: lastStable?.concurrency ?? null,
    firstFailConcurrency: firstFail?.concurrency ?? null,
    maxTolerated: {
      concurrency: lastStable?.concurrency ?? 0,
      rps: lastStable?.rps ?? 0,
      p95Ms: lastStable?.p95 ?? null,
      errRate: lastStable?.errRate ?? null,
    },
    rebalance: plan,
    applied: null,
  };

  if (process.env.APPLY === "1") {
    console.log("\nApplying docker update limits…");
    const applied = applyDockerLimits(plan);
    const compose = patchComposeLimits(plan);
    report.applied = { docker: applied, compose };
    console.log("compose patched; heaps", compose);

    // Retest at prior fail concurrency (or last+step)
    const retestN = firstFail?.concurrency
      || (lastStable ? lastStable.concurrency * 2 : 16);
    console.log(`\n=== retest concurrency ${retestN} ===`);
    await sleep(3000);
    const retest = await runStage(cookie, candidateIds, retestN, STAGE_MS);
    report.retest = retest;
    console.log(
      `retest err=${(retest.errRate * 100).toFixed(1)}% p95=${retest.p95}ms fail=${retest.failed} ${retest.failReasons.join(" ")}`,
    );
    if (!retest.failed) {
      report.maxTolerated = {
        concurrency: retest.concurrency,
        rps: retest.rps,
        p95Ms: retest.p95,
        errRate: retest.errRate,
        afterRebalance: true,
      };
    }
  }

  const outPath = join(OUT, `report-${Date.now()}.json`);
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  writeFileSync(join(OUT, "latest.json"), JSON.stringify(report, null, 2));
  console.log(`\nreport → ${outPath}`);
  console.log(
    `MAX TOLERATED: concurrency=${report.maxTolerated.concurrency} rps≈${Number(report.maxTolerated.rps).toFixed(1)}`,
  );
  console.log("PROPOSED LIMITS (MB / CPUs):");
  for (const name of HR_NAMES) {
    console.log(`  ${name}: ${plan.memMb[name]}m / ${plan.cpus[name]} cpus`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
