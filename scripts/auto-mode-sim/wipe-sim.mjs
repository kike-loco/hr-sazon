#!/usr/bin/env node
/**
 * Delete Auto Mode sim candidates + tagged jobs on live host.
 * Usage: HR_SESSION=... BASE_URL=... node scripts/auto-mode-sim/wipe-sim.mjs [--all-mine]
 */
const BASE = (process.env.BASE_URL || "http://127.0.0.1:3010").replace(/\/$/, "");
const COOKIE = process.env.HR_SESSION || "";
const ALL_MINE = process.argv.includes("--all-mine");

async function api(path, { method = "GET", body } = {}) {
  const headers = { cookie: COOKIE.includes("=") ? COOKIE : `hr_session=${COOKIE}` };
  if (body) headers["content-type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 200) };
  }
  return { ok: res.ok, status: res.status, json };
}

function isSimCandidate(c) {
  if (ALL_MINE) return true;
  const notes = `${c.notes || ""} ${c.profile?.notes || ""}`;
  const email = c.profile?.email || c.email || "";
  return (
    /auto-sim|path120|peer-for/i.test(notes)
    || /@path120\.test|@auto-sim\.test/i.test(email)
    || /^Peer\b/i.test(c.profile?.fullName || "")
  );
}

function isSimJob(j) {
  if (ALL_MINE) return true;
  return /auto-sim/i.test(j.title || "") || /auto-sim/i.test(j.notes || "");
}

async function main() {
  const sess = await api("/api/session");
  if (!sess.ok) throw new Error(`auth ${sess.status}`);
  console.log(`wipe as ${sess.json.email} allMine=${ALL_MINE}`);

  const candRes = await api("/api/candidates");
  const candidates = (candRes.json.candidates || []).filter(isSimCandidate);
  console.log(`candidates to delete: ${candidates.length}`);
  let cdOk = 0;
  for (const c of candidates) {
    const r = await api(`/api/candidates/${c.id}`, { method: "DELETE" });
    if (r.ok) cdOk += 1;
    else process.stderr.write(`c${r.status} `);
  }
  process.stderr.write("\n");

  const jobRes = await api("/api/jobs");
  const jobs = (jobRes.json.jobs || []).filter(isSimJob);
  console.log(`jobs to delete: ${jobs.length}`);
  let jOk = 0;
  for (const j of jobs) {
    const r = await api(`/api/jobs/${j.id}`, { method: "DELETE" });
    if (r.ok) jOk += 1;
  }

  const after = await api("/api/candidates");
  const left = (after.json.candidates || []).filter(isSimCandidate).length;
  console.log(`deleted candidates ${cdOk}/${candidates.length}, jobs ${jOk}/${jobs.length}, sim left=${left}`);
  if (left > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
