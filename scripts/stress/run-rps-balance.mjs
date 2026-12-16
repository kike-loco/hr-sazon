#!/usr/bin/env node
/**
 * RPS-first capacity + rebalance.
 * Failure = cannot complete the offered request rate (5xx / timeout / drop),
 * not p95 latency.
 *
 * Mix is requests/sec for one average concurrent user (recruiter board + rare chat).
 *
 *   node scripts/stress/run-rps-balance.mjs
 *   APPLY=1 node scripts/stress/run-rps-balance.mjs
 */
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";

const BASE = (process.env.BASE_URL || "https://hr-sazon.raggen.ai").replace(/\/$/, "");
const OUT = join(process.cwd(), process.env.STRESS_OUT || ".temp/stress");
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

const MEM_BUDGET_MB = Number(process.env.HR_MEM_BUDGET_MB || 3600);
const CPU_BUDGET = Number(process.env.HR_CPU_BUDGET || 1.6);
const SUCCESS_MIN = Number(process.env.SUCCESS_MIN || 0.97);
const ACHIEVE_MIN = Number(process.env.ACHIEVE_MIN || 0.85);
const CAL_MS = Number(process.env.CAL_MS || 12000);
const MIX_MS = Number(process.env.MIX_MS || 16000);
const REQ_TIMEOUT_MS = Number(process.env.REQ_TIMEOUT_MS || 10000);

/**
 * Average concurrent user = 70% recruiter on board + 30% in-app candidate.
 * Board polls /api/candidates every 4s. Other hits are navigation / ficha / status.
 */
const USER_MIX = [
  { id: "candidates_poll", rps: 0.70 * 0.25, hits: ["Sazon-HR", "sazon-hr-api", "sazon-hr-dgraph"] },
  { id: "wa_status", rps: 0.70 * 0.04, hits: ["Sazon-HR", "sazon-hr-wa"] },
  { id: "session", rps: 0.70 * 0.03, hits: ["Sazon-HR"] },
  { id: "ui_board", rps: 0.70 * 0.03, hits: ["Sazon-HR"] },
  { id: "jobs", rps: 0.70 * 0.03, hits: ["Sazon-HR", "sazon-hr-api", "sazon-hr-dgraph"] },
  { id: "ficha", rps: 0.70 * 0.04, hits: ["Sazon-HR", "sazon-hr-api", "sazon-hr-dgraph"] },
  { id: "prefills", rps: 0.70 * 0.01, hits: ["Sazon-HR", "sazon-hr-api", "sazon-hr-dgraph"] },
  { id: "perfil", rps: 0.70 * 0.01, hits: ["Sazon-HR", "sazon-hr-api", "sazon-hr-dgraph"] },
  { id: "chat_turn", rps: 0.70 * 0.008, hits: ["Sazon-HR", "sazon-hr-api", "sazon-hr-langgraph", "sazon-hr-dgraph"] },
  { id: "cd_inapp", rps: 0.30 * 0.04, hits: ["Sazon-HR", "sazon-hr-langgraph", "sazon-hr-dgraph"] },
  { id: "cd_ficha", rps: 0.30 * 0.05, hits: ["Sazon-HR", "sazon-hr-api", "sazon-hr-dgraph"] },
];

const MIX_RPS_PER_USER = USER_MIX.reduce((s, x) => s + x.rps, 0);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function ssh(cmd, timeoutMs = 45000) {
  const r = spawnSync(
    "ssh",
    ["-i", SSH_KEY, "-o", "BatchMode=yes", "-o", "ConnectTimeout=12", SSH_HOST, cmd],
    { encoding: "utf8", timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 },
  );
  if (r.error) throw r.error;
  return { code: r.status ?? 1, out: r.stdout || "", err: r.stderr || "" };
}

function sshAsync(cmd, timeoutMs = 45000) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "ssh",
      ["-i", SSH_KEY, "-o", "BatchMode=yes", "-o", "ConnectTimeout=12", SSH_HOST, cmd],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("ssh timeout"));
    }, timeoutMs);
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, out, err });
    });
  });
}

function mintCookie() {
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
  if (code !== 0 || !out.trim()) throw new Error(`mint cookie failed: ${err || out}`);
  return out.trim().replace(/\s+/g, "");
}

function statsCmd() {
  return `python3 - <<'PY'
import json, subprocess, re
names = ${JSON.stringify(HR_NAMES)}
raw = subprocess.check_output(["docker","stats","--no-stream","--format","{{.Name}}\\t{{.CPUPerc}}\\t{{.MemUsage}}\\t{{.MemPerc}}"], text=True)
containers = {}
def mb(s):
    s = s.strip()
    m = re.match(r"([\\d.]+)\\s*([KMGT])i?B", s, re.I)
    if not m: return 0.0
    n = float(m.group(1)); u = m.group(2).upper()
    return n*1024 if u=="G" else n if u=="M" else n/1024 if u=="K" else n/(1024*1024)
for line in raw.splitlines():
    parts = line.split("\\t")
    if len(parts) < 4: continue
    name, cpu, mem, mp = parts[:4]
    if name not in names: continue
    used, lim = [x.strip() for x in mem.split("/", 1)]
    containers[name] = {
        "cpuPct": float(cpu.replace("%","") or 0),
        "memUsedMb": mb(used),
        "memLimitMb": mb(lim),
        "memPct": float(mp.replace("%","") or 0),
    }
print(json.dumps({"containers": containers}))
PY`;
}

function parseStats(out) {
  try {
    return JSON.parse(String(out || "").trim().split("\n").filter(Boolean).pop());
  } catch {
    return { containers: {} };
  }
}

function sampleStats() {
  const { code, out } = ssh(statsCmd());
  if (code !== 0) return { containers: {} };
  return parseStats(out);
}

async function sampleStatsAsync() {
  try {
    const { code, out } = await sshAsync(statsCmd());
    if (code !== 0) return { containers: {} };
    return parseStats(out);
  } catch {
    return { containers: {} };
  }
}

function currentLimits() {
  const { out } = ssh(
    "docker inspect --format '{{.Name}} {{.HostConfig.Memory}} {{.HostConfig.NanoCpus}}' "
      + HR_NAMES.join(" "),
  );
  const limits = {};
  for (const line of out.trim().split("\n")) {
    const [nameRaw, mem, nano] = line.trim().split(/\s+/);
    const name = nameRaw.replace(/^\//, "");
    limits[name] = {
      memMb: Math.round(Number(mem) / (1024 * 1024)),
      cpus: Number(nano) > 0 ? Number(nano) / 1e9 : null,
    };
  }
  return limits;
}

async function oneRequest(cookie, spec) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), spec.timeoutMs || REQ_TIMEOUT_MS);
  const started = Date.now();
  try {
    const headers = { accept: "*/*" };
    if (spec.auth !== false) headers.cookie = `hr_session=${cookie}`;
    if (spec.body) headers["content-type"] = "application/json";
    const res = await fetch(`${spec.base || BASE}${spec.path}`, {
      method: spec.method || "GET",
      headers,
      body: spec.body ? JSON.stringify(spec.body) : undefined,
      signal: ctrl.signal,
      redirect: "manual",
    });
    await res.arrayBuffer().catch(() => {});
    const ok = res.status > 0 && res.status < 500;
    return { ok, status: res.status, ms: Date.now() - started };
  } catch (e) {
    return { ok: false, status: 0, ms: Date.now() - started, err: String(e?.name || e) };
  } finally {
    clearTimeout(timer);
  }
}

async function openLoop(cookie, spec, offeredRps, durationMs) {
  const results = [];
  const peaks = Object.fromEntries(HR_NAMES.map((n) => [n, { cpuPct: 0, memUsedMb: 0, memPct: 0 }]));
  let stop = false;
  const sampler = (async () => {
    while (!stop) {
      const snap = await sampleStatsAsync();
      for (const name of HR_NAMES) {
        const c = snap.containers[name];
        if (!c) continue;
        peaks[name].cpuPct = Math.max(peaks[name].cpuPct, c.cpuPct);
        peaks[name].memUsedMb = Math.max(peaks[name].memUsedMb, c.memUsedMb);
        peaks[name].memPct = Math.max(peaks[name].memPct, c.memPct);
      }
      await sleep(2200);
    }
  })();

  const maxInflight = Math.max(8, Math.ceil(offeredRps * 8));
  let inflight = 0;
  let dropped = 0;
  const pending = [];
  const end = Date.now() + durationMs;
  const interval = 1000 / offeredRps;
  let next = Date.now();

  while (Date.now() < end) {
    if (inflight >= maxInflight) {
      dropped += 1;
    } else {
      inflight += 1;
      pending.push(
        oneRequest(cookie, spec).then((r) => {
          inflight -= 1;
          results.push(r);
        }),
      );
    }
    next += interval;
    const wait = next - Date.now();
    if (wait > 0) await sleep(wait);
  }
  await Promise.all(pending);
  stop = true;
  await sampler;

  const okN = results.filter((r) => r.ok).length;
  const successRate = results.length ? okN / (results.length + dropped) : 0;
  const achievedRps = okN / (durationMs / 1000);
  const offered = (results.length + dropped) / (durationMs / 1000);
  const stable = successRate >= SUCCESS_MIN && achievedRps >= offeredRps * ACHIEVE_MIN;
  return {
    offeredRps,
    achievedRps,
    offered,
    n: results.length,
    dropped,
    successRate,
    stable,
    peaks,
    statusCounts: results.reduce((acc, r) => {
      acc[r.status] = (acc[r.status] || 0) + 1;
      return acc;
    }, {}),
    failSample: results.filter((r) => !r.ok).slice(0, 5),
  };
}

async function calibrate(cookie, spec, steps) {
  const stages = [];
  let maxStable = 0;
  let peakAtCap = null;
  for (const rps of steps) {
    const stage = await openLoop(cookie, spec, rps, spec.calMs || CAL_MS);
    stages.push(stage);
    console.log(
      `  ${spec.id} offer=${rps} ach=${stage.achievedRps.toFixed(2)} ok=${(stage.successRate * 100).toFixed(1)}% drop=${stage.dropped} stable=${stage.stable}`,
    );
    if (stage.stable) {
      maxStable = rps;
      peakAtCap = stage.peaks;
    } else {
      break;
    }
    await sleep(Number(process.env.STAGE_COOLDOWN_MS || 2500));
  }
  return { id: spec.id, maxStableRps: maxStable, stages, peakAtCap };
}

function mixDemandPerUser() {
  const demand = Object.fromEntries(HR_NAMES.map((n) => [n, 0]));
  for (const row of USER_MIX) {
    for (const name of row.hits) demand[name] += row.rps;
  }
  // dgraph-zero tracks dgraph control traffic (~15% of alpha query RPS, min idle)
  demand["sazon-hr-dgraph-zero"] = Math.max(0.02, demand["sazon-hr-dgraph"] * 0.15);
  return demand;
}

function rebalance({ demand, caps, limits, idleMem }) {
  const floorsMem = {
    "Sazon-HR": 280,
    "sazon-hr-api": 128,
    "sazon-hr-langgraph": 384,
    "sazon-hr-wa": 256,
    "sazon-hr-dgraph": 768,
    "sazon-hr-dgraph-zero": 192,
  };
  const floorsCpu = {
    "Sazon-HR": 0.18,
    "sazon-hr-api": 0.08,
    "sazon-hr-langgraph": 0.1,
    "sazon-hr-wa": 0.08,
    "sazon-hr-dgraph": 0.25,
    "sazon-hr-dgraph-zero": 0.08,
  };

  // Equalize users-to-saturation: CPU_i proportional to mixDemand_i / (cap_i / cpu_i).
  const cpuNeed = {};
  const memNeed = {};
  for (const name of HR_NAMES) {
    const cap = Math.max(0.05, caps[name] || 1);
    const dem = Math.max(0.01, demand[name]);
    // Inverse headroom: containers that saturate sooner get spare CPU/RAM.
    cpuNeed[name] = dem / cap;
    const peakMem = Math.max(idleMem[name] || 64, floorsMem[name] * 0.45);
    memNeed[name] = Math.max(0.2, (dem / cap) * peakMem);
  }

  const cpus = {};
  const memMb = {};
  // Floors first, then leftover CPU by cpuNeed (headroom equalization).
  let floorCpuSum = HR_NAMES.reduce((s, n) => s + floorsCpu[n], 0);
  let leftoverCpu = Math.max(0, CPU_BUDGET - floorCpuSum);
  const cpuWeightSum = HR_NAMES.reduce((s, n) => s + cpuNeed[n], 0);
  for (const name of HR_NAMES) {
    cpus[name] = Math.round((floorsCpu[name] + leftoverCpu * (cpuNeed[name] / cpuWeightSum)) * 100) / 100;
  }
  let floorMemSum = HR_NAMES.reduce((s, n) => s + floorsMem[n], 0);
  let leftoverMem = Math.max(0, MEM_BUDGET_MB - floorMemSum);
  const memWeightSum = HR_NAMES.reduce((s, n) => s + memNeed[n], 0);
  for (const name of HR_NAMES) {
    memMb[name] = floorsMem[name] + Math.round(leftoverMem * (memNeed[name] / memWeightSum));
  }
  let cpuAlloc = Object.values(cpus).reduce((a, b) => a + b, 0);
  const cpuHot = HR_NAMES.slice().sort((a, b) => cpuNeed[b] - cpuNeed[a])[0];
  cpus[cpuHot] = Math.round((cpus[cpuHot] + (CPU_BUDGET - cpuAlloc)) * 100) / 100;
  let memAlloc = Object.values(memMb).reduce((a, b) => a + b, 0);
  const memHot = HR_NAMES.slice().sort((a, b) => memNeed[b] - memNeed[a])[0];
  memMb[memHot] += MEM_BUDGET_MB - memAlloc;

  return { cpus, memMb, cpuNeed, memNeed };
}

function applyLimits(plan) {
  const out = [];
  for (const name of HR_NAMES) {
    const mb = plan.memMb[name];
    const cpu = plan.cpus[name];
    const { code, out: stdout, err } = ssh(
      `docker update --memory=${mb}m --memory-swap=${mb}m --cpus=${cpu} ${name}`,
    );
    out.push({ name, mb, cpu, ok: code === 0, msg: (stdout || err).trim() });
  }
  return out;
}

function patchCompose(plan) {
  const basePath = join(process.cwd(), "docker-compose.yml");
  const prodPath = join(process.cwd(), "docker-compose.prod.yml");
  let base = readFileSync(basePath, "utf8");
  let prod = readFileSync(prodPath, "utf8");
  const svc = {
    "Sazon-HR": "web",
    "sazon-hr-api": "api",
    "sazon-hr-langgraph": "langgraph",
    "sazon-hr-wa": "wa",
    "sazon-hr-dgraph": "dgraph",
    "sazon-hr-dgraph-zero": "dgraph-zero",
  };
  const set = (text, service, mem, cpus) => {
    const re = new RegExp(`(^  ${service}:[\\s\\S]*?mem_limit:\\s*)\\d+m`, "m");
    if (!re.test(text)) return text;
    let next = text.replace(re, `$1${mem}m`);
    const cpuRe = new RegExp(`(^  ${service}:[\\s\\S]*?)(^    cpus:\\s*)[\\d.]+`, "m");
    if (cpuRe.test(next)) next = next.replace(cpuRe, `$1$2${cpus}`);
    else {
      next = next.replace(
        new RegExp(`(^  ${service}:[\\s\\S]*?mem_limit:\\s*${mem}m)`, "m"),
        `$1\n    cpus: ${cpus}`,
      );
    }
    return next;
  };
  for (const name of HR_NAMES) {
    base = set(base, svc[name], plan.memMb[name], plan.cpus[name]);
    prod = set(prod, svc[name], plan.memMb[name], plan.cpus[name]);
  }
  const lgHeap = Math.max(256, plan.memMb["sazon-hr-langgraph"] - 128);
  const waHeap = Math.max(192, plan.memMb["sazon-hr-wa"] - 96);
  base = base.replace(
    /NODE_OPTIONS: \$\{LANGGRAPH_NODE_OPTIONS:---max-old-space-size=\d+\}/,
    `NODE_OPTIONS: \${LANGGRAPH_NODE_OPTIONS:---max-old-space-size=${lgHeap}}`,
  );
  base = base.replace(
    /NODE_OPTIONS: \$\{WA_NODE_OPTIONS:---max-old-space-size=\d+\}/,
    `NODE_OPTIONS: \${WA_NODE_OPTIONS:---max-old-space-size=${waHeap}}`,
  );
  prod = prod.replace(
    /NODE_OPTIONS: "--max-old-space-size=\d+"/,
    `NODE_OPTIONS: "--max-old-space-size=${lgHeap}"`,
  );
  prod = prod.replace(
    /NODE_OPTIONS: \$\{WA_NODE_OPTIONS:---max-old-space-size=\d+\}/,
    `NODE_OPTIONS: \${WA_NODE_OPTIONS:---max-old-space-size=${waHeap}}`,
  );
  writeFileSync(basePath, base);
  writeFileSync(prodPath, prod);
  return { lgHeap, waHeap };
}

function pickMixSpec(candidateId) {
  const roll = Math.random() * MIX_RPS_PER_USER;
  let acc = 0;
  for (const row of USER_MIX) {
    acc += row.rps;
    if (roll <= acc) {
      if (row.id === "candidates_poll") return { id: row.id, path: "/api/candidates" };
      if (row.id === "wa_status") return { id: row.id, path: "/api/wa/status" };
      if (row.id === "session") return { id: row.id, path: "/api/session" };
      if (row.id === "ui_board") return { id: row.id, path: "/candidatos" };
      if (row.id === "jobs") return { id: row.id, path: "/api/jobs" };
      if (row.id === "ficha" || row.id === "cd_ficha") {
        return { id: row.id, path: `/api/candidates/${candidateId}` };
      }
      if (row.id === "prefills") return { id: row.id, path: "/api/prefills" };
      if (row.id === "perfil") return { id: row.id, path: "/api/perfil" };
      if (row.id === "chat_turn") {
        return {
          id: row.id,
          path: "/api/chat",
          method: "POST",
          body: { message: "hola", candidateId },
          timeoutMs: 30000,
        };
      }
      if (row.id === "cd_inapp") {
        return {
          id: row.id,
          path: `/api/candidates/${candidateId}/in-app-message`,
          method: "POST",
          body: { role: "user", text: "hola" },
          timeoutMs: 30000,
        };
      }
    }
  }
  return { id: "candidates_poll", path: "/api/candidates" };
}

async function mixStage(cookie, candidateId, users, durationMs) {
  const offeredRps = users * MIX_RPS_PER_USER;
  const specFactory = () => pickMixSpec(candidateId);
  // custom open loop with varying specs
  const results = [];
  const peaks = Object.fromEntries(HR_NAMES.map((n) => [n, { cpuPct: 0, memUsedMb: 0, memPct: 0 }]));
  let stop = false;
  const sampler = (async () => {
    while (!stop) {
      const snap = await sampleStatsAsync();
      for (const name of HR_NAMES) {
        const c = snap.containers[name];
        if (!c) continue;
        peaks[name].cpuPct = Math.max(peaks[name].cpuPct, c.cpuPct);
        peaks[name].memUsedMb = Math.max(peaks[name].memUsedMb, c.memUsedMb);
        peaks[name].memPct = Math.max(peaks[name].memPct, c.memPct);
      }
      await sleep(2200);
    }
  })();

  const maxInflight = Math.max(16, Math.ceil(offeredRps * 10));
  let inflight = 0;
  let dropped = 0;
  const pending = [];
  const end = Date.now() + durationMs;
  const interval = 1000 / Math.max(0.1, offeredRps);
  let next = Date.now();
  while (Date.now() < end) {
    if (inflight >= maxInflight) dropped += 1;
    else {
      inflight += 1;
      const spec = specFactory();
      pending.push(
        oneRequest(cookie, spec).then((r) => {
          inflight -= 1;
          results.push({ ...r, id: spec.id });
        }),
      );
    }
    next += interval;
    const wait = next - Date.now();
    if (wait > 0) await sleep(wait);
  }
  await Promise.all(pending);
  stop = true;
  await sampler;
  const okN = results.filter((r) => r.ok).length;
  const successRate = results.length ? okN / (results.length + dropped) : 0;
  const achievedRps = okN / (durationMs / 1000);
  const stable = successRate >= SUCCESS_MIN && achievedRps >= offeredRps * ACHIEVE_MIN;
  return {
    users,
    offeredRps,
    achievedRps,
    successRate,
    dropped,
    n: results.length,
    stable,
    peaks,
    statusCounts: results.reduce((acc, r) => {
      acc[r.status] = (acc[r.status] || 0) + 1;
      return acc;
    }, {}),
  };
}

async function bootstrap(cookie) {
  const res = await fetch(`${BASE}/api/candidates`, {
    headers: { cookie: `hr_session=${cookie}` },
  });
  const json = await res.json();
  return (json.candidates || []).map((c) => c.id).filter(Boolean);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  console.log("mix rps/user", MIX_RPS_PER_USER.toFixed(3), USER_MIX);
  const cookie = process.env.HR_SESSION || mintCookie();
  const ids = await bootstrap(cookie);
  if (!ids.length) throw new Error("no candidates for ficha/chat mix");
  const candidateId = ids[0];
  const limits = currentLimits();
  const idle = sampleStats();
  const idleMem = Object.fromEntries(
    HR_NAMES.map((n) => [n, idle.containers[n]?.memUsedMb || 0]),
  );

  console.log("\n=== isolated RPS calibration ===");
  const specs = [
    { id: "ui_board", path: "/candidatos", steps: [4, 8, 12, 16, 24, 32, 48] },
    { id: "session", path: "/api/session", steps: [8, 16, 24, 32, 48, 64] },
    { id: "candidates_poll", path: "/api/candidates", steps: [3, 4, 5, 6, 8, 10, 12] },
    { id: "jobs", path: "/api/jobs", steps: [4, 8, 12, 16, 24, 32] },
    { id: "ficha", path: `/api/candidates/${candidateId}`, steps: [4, 8, 12, 16, 24, 32] },
    { id: "prefills", path: "/api/prefills", steps: [4, 8, 12, 16, 24] },
    { id: "perfil", path: "/api/perfil", steps: [4, 8, 12, 16, 24] },
    { id: "wa_status", path: "/api/wa/status", steps: [4, 8, 12, 16, 24, 32] },
    {
      id: "chat_turn",
      path: "/api/chat",
      method: "POST",
      body: { message: "hola", candidateId },
      timeoutMs: 30000,
      calMs: 10000,
      steps: [0.5, 1, 2, 3],
    },
    {
      id: "lg_health",
      path: "/lg/health",
      auth: false,
      steps: [8, 16, 32, 48, 64],
    },
  ];

  const calibrations = {};
  const reuse = (process.env.REUSE_CAL === "1" || process.env.SKIP_CAL === "1")
    ? JSON.parse(readFileSync(join(OUT, "rps-latest.json"), "utf8")).calibrations
    : null;
  for (const spec of specs) {
    if (process.env.SKIP_CAL === "1" && reuse?.[spec.id]) {
      calibrations[spec.id] = reuse[spec.id];
      console.log(`\ncal ${spec.id} skipped max=${reuse[spec.id].maxStableRps}`);
      continue;
    }
    if (reuse?.[spec.id] && spec.id !== "candidates_poll") {
      calibrations[spec.id] = reuse[spec.id];
      console.log(`\ncal ${spec.id} reused max=${reuse[spec.id].maxStableRps}`);
      continue;
    }
    console.log(`\ncal ${spec.id}`);
    calibrations[spec.id] = await calibrate(cookie, spec, spec.steps);
  }

  // Internal health RPS for api / wa / dgraph via host curls (process capacity).
  let internal = {};
  if (process.env.SKIP_CAL === "1") {
    internal = JSON.parse(readFileSync(join(OUT, "rps-latest.json"), "utf8")).internal || {};
    console.log("\ncal internal skipped", internal);
  } else {
  console.log("\ncal internal health (on-host)");
  const internalPy = `python3 - <<'PY'
import json, time, urllib.request, subprocess
targets = {
  "api_health": "http://127.0.0.1:8020/health",
  "lg_health_local": "http://127.0.0.1:4113/health",
}
def hit(url):
    try:
        with urllib.request.urlopen(url, timeout=4) as r:
            return 200 <= r.status < 500
    except Exception:
        return False
def wa():
    try:
        out = subprocess.check_output(["docker","exec","sazon-hr-wa","node","-e","fetch('http://127.0.0.1:8080/live').then(r=>process.stdout.write(String(r.status))).catch(()=>process.stdout.write('0'))"], text=True, timeout=4)
        return out.strip().startswith("2")
    except Exception:
        return False
def dg():
    try:
        subprocess.check_output(["docker","exec","sazon-hr-dgraph","wget","-qO-","http://127.0.0.1:8080/health"], timeout=4)
        return True
    except Exception:
        return False
fns = {**{k: (lambda u=u: hit(u)) for k,u in targets.items()}, "wa_live": wa, "dgraph_health": dg}
out = {}
for name, fn in fns.items():
    max_ok = 0
    for rps in (16, 32, 48, 64, 96):
        n = ok = 0
        end = time.time() + 5
        interval = 1.0 / rps
        nxt = time.time()
        while time.time() < end:
            n += 1
            if fn(): ok += 1
            nxt += interval
            sl = nxt - time.time()
            if sl > 0: time.sleep(sl)
        ach = ok / 5.0
        stable = (ok / max(1,n) >= 0.97) and (ach >= rps * 0.5)
        print(f"  {name} offer={rps} ach={ach:.1f} ok={ok}/{n} stable={stable}", flush=True)
        if stable: max_ok = rps
        else: break
    out[name] = max_ok
print("INTERNAL " + json.dumps(out))
PY`;
  const internalRun = ssh(internalPy, 180000);
  process.stdout.write(internalRun.out);
  const internalLine = (internalRun.out || "").trim().split("\n").filter((l) => l.startsWith("INTERNAL ")).pop();
  internal = internalLine ? JSON.parse(internalLine.slice("INTERNAL ".length)) : {};
  if (internalRun.code !== 0) console.error(internalRun.err);
  }

  const demand = mixDemandPerUser();
  // Container capacity = isolated path capacity that dominates that container.
  const chainCap = Math.max(
    1,
    Math.min(
      calibrations.candidates_poll.maxStableRps || 1,
      calibrations.jobs.maxStableRps || 99,
      calibrations.ficha.maxStableRps || 99,
    ),
  );
  const caps = {
    // Limiting path for the container, not the easiest health/UI hit.
    "Sazon-HR": Math.max(1, Math.min(calibrations.ui_board.maxStableRps || 1, chainCap)),
    "sazon-hr-api": chainCap,
    "sazon-hr-langgraph": Math.max(calibrations.chat_turn.maxStableRps || 1, 1),
    "sazon-hr-wa": Math.max(calibrations.wa_status.maxStableRps || 1, 1),
    "sazon-hr-dgraph": chainCap,
    "sazon-hr-dgraph-zero": Math.max(8, Math.round(chainCap * 0.5)),
  };

  const headroomUsers = {};
  for (const name of HR_NAMES) {
    headroomUsers[name] = caps[name] / Math.max(0.01, demand[name]);
  }
  const bottleneck = HR_NAMES.slice().sort((a, b) => headroomUsers[a] - headroomUsers[b])[0];
  const balancedUsersBefore = Math.floor(Math.min(...Object.values(headroomUsers)));

  const plan = rebalance({ demand, caps, limits, idleMem });
  console.log("\ndemand rps/user", demand);
  console.log("caps rps", caps);
  console.log("headroom users", headroomUsers);
  console.log("bottleneck", bottleneck, "balanced users~", balancedUsersBefore);
  console.log("plan", plan);

  const report = {
    at: new Date().toISOString(),
    mix: USER_MIX,
    mixRpsPerUser: MIX_RPS_PER_USER,
    limitsBefore: limits,
    calibrations,
    internal,
    demand,
    caps,
    headroomUsers,
    bottleneck,
    balancedUsersBefore,
    plan,
  };

  if (process.env.APPLY === "1" && process.env.SKIP_APPLY !== "1") {
    report.applied = applyLimits(plan);
    report.compose = patchCompose(plan);
    await sleep(4000);
  }

  console.log("\n=== mixed user-mix RPS ===");
  const mixStages = [];
  let lastStable = null;
  for (const users of (process.env.MIX_USERS || "16,24,32,40,48,64,80").split(",").map(Number)) {
    const stage = await mixStage(cookie, candidateId, users, MIX_MS);
    mixStages.push(stage);
    console.log(
      `users=${users} offer=${stage.offeredRps.toFixed(2)} ach=${stage.achievedRps.toFixed(2)} ok=${(stage.successRate * 100).toFixed(1)}% drop=${stage.dropped} stable=${stage.stable}`,
    );
    for (const name of HR_NAMES) {
      const p = stage.peaks[name];
      console.log(`  ${name} cpu=${p.cpuPct.toFixed(1)}% mem=${p.memPct.toFixed(0)}%`);
    }
    if (stage.stable) lastStable = stage;
    else break;
  }
  report.mixStages = mixStages;
  report.maxTolerated = lastStable
    ? {
        concurrentUsers: lastStable.users,
        requestRps: lastStable.achievedRps,
        offeredRps: lastStable.offeredRps,
        successRate: lastStable.successRate,
      }
    : { concurrentUsers: 0, requestRps: 0 };

  const outPath = join(OUT, `rps-balance-${Date.now()}.json`);
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  writeFileSync(join(OUT, "rps-latest.json"), JSON.stringify(report, null, 2));
  console.log("\nreport", outPath);
  console.log("MAX TOLERATED", report.maxTolerated);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
