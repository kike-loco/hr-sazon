#!/usr/bin/env node
const BASE = (process.env.BASE_URL || "https://hr-sazon.raggen.ai").replace(/\/$/, "");
const COOKIE = process.env.HR_SESSION || "";
const STEPS = (process.env.STEPS || "4,6,8,10,12,14,16").split(",").map(Number);
const MS = Number(process.env.STAGE_MS || 10000);
const TIMEOUT = Number(process.env.REQ_TIMEOUT_MS || 12000);

async function one() {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT);
  const started = Date.now();
  try {
    const res = await fetch(`${BASE}/api/candidates`, {
      headers: { cookie: `hr_session=${COOKIE}` },
      signal: ctrl.signal,
    });
    await res.arrayBuffer();
    return { ok: res.status < 500, status: res.status, ms: Date.now() - started };
  } catch (e) {
    return { ok: false, status: 0, ms: Date.now() - started, err: String(e.name || e) };
  } finally {
    clearTimeout(t);
  }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function stage(rps) {
  const results = [];
  const pending = [];
  const end = Date.now() + MS;
  const interval = 1000 / rps;
  let next = Date.now();
  while (Date.now() < end) {
    pending.push(one().then((r) => results.push(r)));
    next += interval;
    const wait = next - Date.now();
    if (wait > 0) await sleep(wait);
  }
  await Promise.all(pending);
  const ok = results.filter((r) => r.ok).length;
  const counts = results.reduce((a, r) => { a[r.status] = (a[r.status] || 0) + 1; return a; }, {});
  const lat = results.map((r) => r.ms).sort((a, b) => a - b);
  const p95 = lat[Math.min(lat.length - 1, Math.ceil(0.95 * lat.length) - 1)] || 0;
  console.log(JSON.stringify({
    rps,
    n: results.length,
    okRate: ok / results.length,
    ach: ok / (MS / 1000),
    p95,
    counts,
  }));
}

for (const rps of STEPS) {
  await stage(rps);
  await sleep(2000);
}
