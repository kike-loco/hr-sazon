/**
 * One-shot: reassign Candidate.recruiterId from FROM → TARGET in Dgraph.
 * Run inside the web container (has DGRAPH_* env).
 *
 *   docker exec -e TARGET=... -e FROM=auto-sim Sazon-HR node /tmp/reassign-owner.mjs
 */
const TARGET = process.env.TARGET || "LkEuV5hfo4Wc7Pr804NR7MyByRF2";
const FROM = process.env.FROM || "auto-sim";
const dgraphUrl = (process.env.DGRAPH_URL || "http://dgraph:8080").replace(/\/$/, "");
const user = process.env.DGRAPH_USER;
const password = process.env.DGRAPH_PASSWORD;

async function login() {
  const res = await fetch(`${dgraphUrl}/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userid: user, password }),
  });
  if (!res.ok) throw new Error(`login ${res.status}`);
  const body = await res.json();
  const token = body.data?.accessJWT ?? body.accessJWT;
  if (!token) throw new Error("no accessJWT");
  return token;
}

async function main() {
  if (!user || !password) throw new Error("missing DGRAPH_USER/PASSWORD");
  console.log(`FROM=${FROM} TARGET=${TARGET} dgraph=${dgraphUrl}`);
  const token = await login();
  const q = await fetch(`${dgraphUrl}/query`, {
    method: "POST",
    headers: { "content-type": "application/json", "X-Dgraph-AccessToken": token },
    body: JSON.stringify({ query: "{ q(func: type(Candidate)) { uid Candidate.payload } }" }),
  });
  if (!q.ok) throw new Error(`query ${q.status}`);
  const data = await q.json();
  const rows = data.data?.q ?? [];
  const set = [];
  for (const row of rows) {
    let c;
    try {
      c = JSON.parse(row["Candidate.payload"]);
    } catch {
      continue;
    }
    if (c.recruiterId !== FROM) continue;
    c.recruiterId = TARGET;
    c.organizationId = c.organizationId || "hr-challenge";
    set.push({ uid: row.uid, "Candidate.payload": JSON.stringify(c) });
  }
  console.log(JSON.stringify({ totalRows: rows.length, matched: set.length }));
  for (let i = 0; i < set.length; i += 40) {
    const chunk = set.slice(i, i + 40);
    const mut = await fetch(`${dgraphUrl}/mutate?commitNow=true`, {
      method: "POST",
      headers: { "content-type": "application/json", "X-Dgraph-AccessToken": token },
      body: JSON.stringify({ set: chunk }),
    });
    if (!mut.ok) {
      throw new Error(`mutate ${mut.status} ${(await mut.text()).slice(0, 300)}`);
    }
    console.log(`chunk ${i}+${chunk.length} ok`);
  }
  console.log("DONE");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
