#!/usr/bin/env bash
# Production reset for HR Sazón.
# Default is a read-only inventory. The wipe runs only with --yes.
set -euo pipefail

MODE="dry-run"
if [[ "${1:-}" == "--yes" ]]; then
  MODE="yes"
elif [[ "${1:-}" == "--dry-run" || "${1:-}" == "" ]]; then
  MODE="dry-run"
else
  echo "usage: bash .cursor/skills/reset/scripts/reset-prod.sh [--dry-run|--yes]" >&2
  exit 2
fi

SSH_KEY="${SSH_KEY:-$HOME/.cursor/skills/oracle-vm/ssh/oci-a1.key}"
SSH_HOST="${SSH_HOST:-ubuntu@163.192.154.69}"
PUBLIC_ORIGIN="${PUBLIC_ORIGIN:-https://hr-sazon.raggen.ai}"

if [[ ! -f "$SSH_KEY" ]]; then
  echo "missing ssh key: $SSH_KEY" >&2
  exit 1
fi

ssh_prod() {
  ssh -i "$SSH_KEY" -o ConnectTimeout=15 -o StrictHostKeyChecking=accept-new "$SSH_HOST" "$@"
}

inventory() {
  ssh_prod 'bash -s' <<'EOF'
set -euo pipefail
echo "=== mounts ==="
docker inspect Sazon-HR --format '{{range .Mounts}}web {{.Name}} -> {{.Destination}}{{"\n"}}{{end}}'
docker inspect sazon-hr-api --format '{{range .Mounts}}api {{.Name}} -> {{.Destination}}{{"\n"}}{{end}}'
docker inspect sazon-hr-wa --format '{{range .Mounts}}wa {{.Name}} -> {{.Destination}}{{"\n"}}{{end}}'
echo "=== web files ==="
docker exec -i Sazon-HR node <<'NODE'
const fs = require("fs");
const dir = "/app/apps/web/data";
function count(name, key) {
  const path = dir + "/" + name;
  if (!fs.existsSync(path)) return { name, missing: true };
  const body = JSON.parse(fs.readFileSync(path, "utf8"));
  const rows = body[key];
  return { name, count: Array.isArray(rows) ? rows.length : null };
}
const cvsDir = "/app/apps/web/public/uploads/cvs";
const cvs = fs.existsSync(cvsDir) ? fs.readdirSync(cvsDir).length : 0;
console.log(JSON.stringify({
  store: count("store.json", "candidates"),
  jobs: count("jobs.json", "jobs"),
  e2e: count("e2e-store.json", "candidates"),
  prefills: count("prefills.json", "prefills"),
  googleCreds: count("google-creds.json", "creds"),
  localCvs: cvs,
  storageAccount: Boolean((process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim()),
}));
NODE
echo "=== api files ==="
docker exec -i sazon-hr-api python - <<'PY'
import json, os
out = {}
for name, key in (("store.json", "candidates"), ("jobs.json", "jobs"), ("prefills.json", "prefills")):
    path = "/data/" + name
    if not os.path.exists(path):
        out[name] = {"missing": True}
        continue
    body = json.load(open(path))
    rows = body.get(key)
    out[name] = {"count": len(rows) if isinstance(rows, list) else None}
print(json.dumps(out))
PY
echo "=== dgraph ==="
docker exec -i sazon-hr-api python - <<'PY'
import json, os, urllib.request
url = os.environ["DGRAPH_URL"].rstrip("/")
login = json.dumps({"userid": os.environ["DGRAPH_USER"], "password": os.environ["DGRAPH_PASSWORD"]}).encode()
req = urllib.request.Request(url + "/login", data=login, headers={"Content-Type": "application/json"})
body = json.loads(urllib.request.urlopen(req, timeout=20).read().decode())
token = (body.get("data") or {}).get("accessJWT") or body.get("accessJWT")
if not token:
    raise SystemExit("dgraph login failed")
query = "{ candidates(func: type(Candidate)) { count(uid) } creds(func: type(GoogleCred)) { count(uid) } }"
req = urllib.request.Request(url + "/query", data=query.encode(), headers={"Content-Type": "application/dql", "X-Dgraph-AccessToken": token})
print(urllib.request.urlopen(req, timeout=40).read().decode())
PY
echo "=== whatsapp ==="
docker exec sazon-hr-wa node -e '
const token = process.env.WHATSAPP_BRIDGE_TOKEN || "";
fetch("http://127.0.0.1:8080/health", { headers: { authorization: "Bearer " + token } })
  .then(async (r) => {
    const body = await r.json();
    const sessions = (body.sessions || []).map((s) => ({ id: s.id, ready: s.ready, pairing: s.pairing }));
    console.log(JSON.stringify({ status: r.status, ok: body.ok, sessions }));
  });
'
echo "=== session secret ==="
python3 - <<'PY'
from pathlib import Path
text = Path("/opt/hr-assist/.env").read_text()
found = False
for line in text.splitlines():
    if line.startswith("SESSION_SECRET="):
        found = True
        value = line.split("=", 1)[1].strip()
        print("SESSION_SECRET set", bool(value), "len", len(value))
print("found", found)
PY
EOF
}

wipe() {
  ssh_prod 'bash -s' <<'EOF'
set -euo pipefail

mounted=$(docker inspect Sazon-HR --format '{{range .Mounts}}{{if eq .Destination "/app/apps/web/data"}}yes{{end}}{{end}}')
if [[ "$mounted" != "yes" ]]; then
  echo "web data is not mounted at /app/apps/web/data; refuse to wipe until web_data is mounted" >&2
  exit 3
fi

echo "=== snapshot prefills ==="
docker exec -i Sazon-HR node <<'NODE'
const fs = require("fs");
const src = "/app/apps/web/data/prefills.json";
const body = JSON.parse(fs.readFileSync(src, "utf8"));
if (!Array.isArray(body.prefills) || body.prefills.length === 0) {
  console.error("prefills missing");
  process.exit(1);
}
fs.writeFileSync("/tmp/prefills-keep.json", JSON.stringify({ prefills: body.prefills }, null, 2));
console.log("web prefills", body.prefills.length);
NODE
docker cp Sazon-HR:/tmp/prefills-keep.json /tmp/prefills-keep.json
python3 - <<'PY'
import json
body = json.load(open("/tmp/prefills-keep.json"))
print("host snapshot", len(body["prefills"]))
if not body["prefills"]:
    raise SystemExit("empty prefills snapshot")
PY

echo "=== delete dgraph candidates and google creds ==="
GROOT_PASSWORD=$(python3 - <<'PY'
from pathlib import Path
for line in Path("/opt/hr-assist/.env").read_text().splitlines():
    if line.startswith("DGRAPH_GROOT_PASSWORD="):
        print(line.split("=", 1)[1].strip())
        break
PY
)
docker exec -e DGRAPH_GROOT_PASSWORD="$GROOT_PASSWORD" -i sazon-hr-api python - <<'PY'
import json, os, time, urllib.request

url = os.environ["DGRAPH_URL"].rstrip("/")

def login(user, password):
    req = urllib.request.Request(
        url + "/login",
        data=json.dumps({"userid": user, "password": password}).encode(),
        headers={"Content-Type": "application/json"},
    )
    body = json.loads(urllib.request.urlopen(req, timeout=20).read().decode())
    token = (body.get("data") or {}).get("accessJWT") or body.get("accessJWT")
    if not token:
        raise RuntimeError("login failed for " + user)
    return token

def call(token, path, data, content_type, timeout=40):
    last = None
    for attempt in range(4):
        req = urllib.request.Request(
            url + path,
            data=data if isinstance(data, bytes) else data.encode(),
            headers={"Content-Type": content_type, "X-Dgraph-AccessToken": token},
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode())
        except Exception as exc:
            last = exc
            time.sleep(1 + attempt)
    raise last

def uids(token, query):
    body = call(token, "/query", query, "application/dql")
    rows = ((body.get("data") or {}).get("q") or [])
    return [row["uid"] for row in rows if row.get("uid")]

CANDIDATE_PREDS = (
    "Candidate.id",
    "Candidate.token",
    "Candidate.status",
    "Candidate.payload",
    "dgraph.type",
)
CRED_PREDS = (
    "GoogleCred.id",
    "GoogleCred.accessToken",
    "GoogleCred.refreshToken",
    "GoogleCred.expiry",
    "GoogleCred.scope",
    "dgraph.type",
)

def delete_preds(token, uids_to_drop, preds):
    if not uids_to_drop:
        return
    # JSON uid-only delete is ACL-fragile; explicit RDF predicate deletes are reliable.
    lines = []
    for uid in uids_to_drop:
        for pred in preds:
            lines.append(f"  <{uid}> <{pred}> * .")
    rdf = "{ delete {\n" + "\n".join(lines) + "\n} }"
    body = call(token, "/mutate?commitNow=true", rdf, "application/rdf")
    if body.get("errors"):
        raise RuntimeError(json.dumps(body["errors"])[:300])

web = login(os.environ["DGRAPH_USER"], os.environ["DGRAPH_PASSWORD"])
candidate_uids = sorted(set(
    uids(web, "{ q(func: type(Candidate)) { uid } }")
    + uids(web, "{ q(func: has(Candidate.id)) { uid } }")
    + uids(web, "{ q(func: has(Candidate.payload)) { uid } }")
))
cred_uids = sorted(set(uids(web, "{ q(func: type(GoogleCred)) { uid } }")))
print("candidate uids", len(candidate_uids), "google cred uids", len(cred_uids))

groot_password = (os.environ.get("DGRAPH_GROOT_PASSWORD") or "").strip() or "password"
token = web
try:
    delete_preds(token, candidate_uids, CANDIDATE_PREDS)
    delete_preds(token, cred_uids, CRED_PREDS)
    # Verify; escalate to groot if ACL left indexed predicates behind.
    left_ids = uids(token, "{ q(func: has(Candidate.id)) { uid } }")
    left_type = uids(token, "{ q(func: type(Candidate)) { uid } }")
    if left_ids or left_type:
        raise RuntimeError("service ACL incomplete")
except Exception as exc:
    print("service delete incomplete", type(exc).__name__)
    token = login("groot", groot_password)
    # Re-query as groot in case service could not see all uids.
    candidate_uids = sorted(set(
        uids(token, "{ q(func: type(Candidate)) { uid } }")
        + uids(token, "{ q(func: has(Candidate.id)) { uid } }")
        + uids(token, "{ q(func: has(Candidate.payload)) { uid } }")
        + candidate_uids
    ))
    cred_uids = sorted(set(uids(token, "{ q(func: type(GoogleCred)) { uid } }") + cred_uids))
    delete_preds(token, candidate_uids, CANDIDATE_PREDS)
    delete_preds(token, cred_uids, CRED_PREDS)
PY

docker exec -i sazon-hr-api python - <<'PY'
import json, os, urllib.request
url = os.environ["DGRAPH_URL"].rstrip("/")
req = urllib.request.Request(
    url + "/login",
    data=json.dumps({"userid": os.environ["DGRAPH_USER"], "password": os.environ["DGRAPH_PASSWORD"]}).encode(),
    headers={"Content-Type": "application/json"},
)
body = json.loads(urllib.request.urlopen(req, timeout=20).read().decode())
token = (body.get("data") or {}).get("accessJWT") or body.get("accessJWT")
query = "{ candidates(func: type(Candidate)) { count(uid) } ids(func: has(Candidate.id)) { count(uid) } creds(func: type(GoogleCred)) { count(uid) } }"
req = urllib.request.Request(url + "/query", data=query.encode(), headers={"Content-Type": "application/dql", "X-Dgraph-AccessToken": token})
result = json.loads(urllib.request.urlopen(req, timeout=40).read().decode())
data = result.get("data") or {}
def n(key):
    rows = data.get(key) or [{}]
    return int(rows[0].get("count") or 0)
print("dgraph left", n("candidates"), n("ids"), n("creds"))
if n("candidates") or n("ids") or n("creds"):
    raise SystemExit("dgraph still has records")
PY

echo "=== empty api stores, keep prefills ==="
docker cp /tmp/prefills-keep.json sazon-hr-api:/tmp/prefills-keep.json
docker exec -i sazon-hr-api python - <<'PY'
import json
from pathlib import Path
keep = json.loads(Path("/tmp/prefills-keep.json").read_text())
prefills = keep.get("prefills") or []
if not prefills:
    raise SystemExit("no prefills to keep")
Path("/data/store.json").write_text(json.dumps({"candidates": []}, indent=2) + "\n")
Path("/data/jobs.json").write_text(json.dumps({"jobs": []}, indent=2) + "\n")
Path("/data/prefills.json").write_text(json.dumps({"prefills": prefills}, indent=2) + "\n")
print("api", 0, 0, len(prefills))
PY

echo "=== empty web stores, keep prefills ==="
docker cp /tmp/prefills-keep.json Sazon-HR:/tmp/prefills-keep.json
docker exec -i Sazon-HR node <<'NODE'
const fs = require("fs");
const dir = "/app/apps/web/data";
const keep = JSON.parse(fs.readFileSync("/tmp/prefills-keep.json", "utf8"));
if (!Array.isArray(keep.prefills) || !keep.prefills.length) throw new Error("web prefills empty");
fs.writeFileSync(dir + "/prefills.json", JSON.stringify({ prefills: keep.prefills }, null, 2));
fs.writeFileSync(dir + "/store.json", JSON.stringify({ candidates: [] }, null, 2));
fs.writeFileSync(dir + "/jobs.json", JSON.stringify({ jobs: [] }, null, 2));
fs.writeFileSync(dir + "/e2e-store.json", JSON.stringify({ candidates: [] }, null, 2));
fs.writeFileSync(dir + "/google-creds.json", JSON.stringify({ creds: [] }, null, 2));
const cvs = "/app/apps/web/public/uploads/cvs";
if (fs.existsSync(cvs)) {
  for (const name of fs.readdirSync(cvs)) fs.rmSync(cvs + "/" + name, { recursive: true, force: true });
}
console.log(JSON.stringify({
  candidates: JSON.parse(fs.readFileSync(dir + "/store.json", "utf8")).candidates.length,
  jobs: JSON.parse(fs.readFileSync(dir + "/jobs.json", "utf8")).jobs.length,
  prefills: JSON.parse(fs.readFileSync(dir + "/prefills.json", "utf8")).prefills.length,
  creds: JSON.parse(fs.readFileSync(dir + "/google-creds.json", "utf8")).creds.length,
}));
NODE

echo "=== firebase storage cvs ==="
docker exec -i Sazon-HR node <<'NODE'
const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
if (!raw) {
  console.log(JSON.stringify({ storage: "unverified", reason: "no service account" }));
  process.exit(0);
}
(async () => {
  const admin = require("firebase-admin");
  const cred = JSON.parse(raw);
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(cred),
      storageBucket: process.env.FIREBASE_STORAGE_BUCKET || "hr-challenge-hr.appspot.com",
    });
  }
  const bucket = admin.storage().bucket();
  const [files] = await bucket.getFiles({ prefix: "cvs/" });
  for (const file of files) await file.delete({ ignoreNotFound: true });
  const [left] = await bucket.getFiles({ prefix: "cvs/" });
  console.log(JSON.stringify({ storage: "deleted", before: files.length, left: left.length }));
  if (left.length) process.exit(1);
})().catch((err) => {
  console.error("storage delete failed", err && err.message);
  process.exit(1);
});
NODE

echo "=== wipe whatsapp auth ==="
VOL=$(docker inspect sazon-hr-wa --format '{{range .Mounts}}{{if eq .Destination "/data/wa-auth"}}{{.Name}}{{end}}{{end}}')
if [[ -z "$VOL" ]]; then
  echo "wa auth volume missing" >&2
  exit 1
fi
docker stop sazon-hr-wa
# find -delete clears nested auth dirs; glob rm can miss recreated session folders.
docker run --rm -v "$VOL":/data alpine sh -c 'find /data -mindepth 1 -delete; ls -la /data'
docker start sazon-hr-wa
for i in $(seq 1 20); do
  status=$(docker inspect sazon-hr-wa --format '{{.State.Health.Status}}')
  echo "wa health $i $status"
  if [[ "$status" == "healthy" ]]; then break; fi
  sleep 3
done
# Do not call authenticated /api/wa/status from web — that creates a new pairing session.
docker exec sazon-hr-wa node -e '
const token = process.env.WHATSAPP_BRIDGE_TOKEN || "";
fetch("http://127.0.0.1:8080/health", { headers: { authorization: "Bearer " + token } })
  .then(async (r) => {
    const body = await r.json();
    const sessions = body.sessions || [];
    const linked = sessions.filter((s) => s.ready);
    console.log(JSON.stringify({ status: r.status, sessions: sessions.length, linked: linked.length }));
    if (linked.length) process.exit(1);
  });
'

echo "=== rotate session secret ==="
python3 - <<'PY'
import secrets
from pathlib import Path
path = Path("/opt/hr-assist/.env")
text = path.read_text()
new = secrets.token_hex(24)
out = []
replaced = False
for line in text.splitlines():
    if line.startswith("SESSION_SECRET="):
        out.append("SESSION_SECRET=" + new)
        replaced = True
    else:
        out.append(line)
if not replaced:
    raise SystemExit("SESSION_SECRET missing")
path.write_text("\n".join(out) + "\n")
print("SESSION_SECRET rotated", True, "len", len(new))
PY

cd /opt/hr-assist
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --no-deps --force-recreate web api
for i in $(seq 1 30); do
  code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:3010/login || true)
  echo "login $i $code"
  if [[ "$code" == "200" ]]; then break; fi
  sleep 2
done

echo "=== verify files after recreate ==="
docker exec -i Sazon-HR node <<'NODE'
const fs = require("fs");
const dir = "/app/apps/web/data";
const candidates = JSON.parse(fs.readFileSync(dir + "/store.json", "utf8")).candidates.length;
const jobs = JSON.parse(fs.readFileSync(dir + "/jobs.json", "utf8")).jobs.length;
const prefills = JSON.parse(fs.readFileSync(dir + "/prefills.json", "utf8")).prefills.length;
const creds = JSON.parse(fs.readFileSync(dir + "/google-creds.json", "utf8")).creds.length;
const keep = JSON.parse(fs.readFileSync("/tmp/prefills-keep.json", "utf8")).prefills.length;
console.log(JSON.stringify({ candidates, jobs, prefills, creds, keep }));
if (candidates || jobs || creds || prefills !== keep) process.exit(1);
NODE
docker exec sazon-hr-wa node -e '
const token = process.env.WHATSAPP_BRIDGE_TOKEN || "";
fetch("http://127.0.0.1:8080/health", { headers: { authorization: "Bearer " + token } })
  .then(async (r) => {
    const body = await r.json();
    const sessions = body.sessions || [];
    const linked = sessions.filter((s) => s.ready);
    console.log(JSON.stringify({ sessions: sessions.length, linked: linked.length }));
    if (linked.length) process.exit(1);
  });
'
EOF
}

public_probes() {
  echo "=== public probes ==="
  curl -sS -D- -o /tmp/hr-reset-login.html --max-time 20 "$PUBLIC_ORIGIN/login" | head -n 12
  python3 -c "print('google', open('/tmp/hr-reset-login.html').read().count('Continue with Google'))"
  for p in /candidatos /jobs /prefills; do
    echo "--- GET $p ---"
    curl -sS -D- -o /dev/null --max-time 20 "$PUBLIC_ORIGIN$p" | head -n 8
  done
  for p in /api/candidates /api/jobs /api/prefills /api/session /api/wa/status; do
    echo "--- GET $p ---"
    curl -sS -D- --max-time 20 "$PUBLIC_ORIGIN$p"
    echo
  done
}

echo "mode $MODE"
inventory
if [[ "$MODE" == "dry-run" ]]; then
  public_probes
  echo "dry-run only; re-run with --yes to wipe production"
  exit 0
fi

wipe
inventory
public_probes
echo "reset complete"
