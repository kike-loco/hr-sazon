import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { dgraphConfigured, dgraphFetch } from "@/lib/dgraph";

export type GoogleCred = {
  recruiterId: string;
  email: string;
  accessToken: string;
  /** Unix ms when the access token was stored (Google tokens ~1h). */
  storedAt: number;
  /** Dedicated HR Sazón secondary calendar id. Never `primary`. */
  calendarId?: string;
};

const file = resolve(
  process.env.GOOGLE_CREDS_PATH
    ?? resolve(dirname(process.env.STORE_PATH ?? "data/store.json"), "google-creds.json"),
);

type Board = { creds: GoogleCred[] };

const schema = `
GoogleCred.recruiterId: string @index(exact) .
GoogleCred.email: string .
GoogleCred.accessToken: string .
GoogleCred.storedAt: int .
GoogleCred.calendarId: string .
`.trim();

let schemaReady: Promise<void> | null = null;

function ensureSchema(): Promise<void> {
  if (!dgraphConfigured()) return Promise.resolve();
  if (process.env.DGRAPH_USER?.trim()) {
    schemaReady ??= Promise.resolve();
    return schemaReady;
  }
  schemaReady ??= dgraphFetch("/alter", {
    method: "POST",
    headers: { "content-type": "application/rdf" },
    body: schema,
  }).then((response) => {
    if (!response.ok) throw new Error(`dgraph alter googlecred ${response.status}`);
  });
  return schemaReady;
}

async function readFileBoard(): Promise<GoogleCred[]> {
  if (!existsSync(file)) return [];
  try {
    return (JSON.parse(readFileSync(file, "utf8")) as Board).creds ?? [];
  } catch {
    return [];
  }
}

function writeFileBoard(creds: GoogleCred[]) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ creds }, null, 2));
}

async function readAll(): Promise<GoogleCred[]> {
  if (!dgraphConfigured()) return readFileBoard();
  await ensureSchema();
  const response = await dgraphFetch("/query", {
    method: "POST",
    headers: { "content-type": "application/dql" },
    body: `{ q(func: type(GoogleCred)) {
      uid
      GoogleCred.recruiterId
      GoogleCred.email
      GoogleCred.accessToken
      GoogleCred.storedAt
      GoogleCred.calendarId
    } }`,
  });
  if (!response.ok) return readFileBoard();
  const body = (await response.json()) as {
    data?: {
      q?: {
        "GoogleCred.recruiterId"?: string;
        "GoogleCred.email"?: string;
        "GoogleCred.accessToken"?: string;
        "GoogleCred.storedAt"?: number;
        "GoogleCred.calendarId"?: string;
      }[];
    };
  };
  const rows = (body.data?.q ?? [])
    .filter((row) => row["GoogleCred.recruiterId"] && row["GoogleCred.accessToken"])
    .map((row) => ({
      recruiterId: row["GoogleCred.recruiterId"]!,
      email: row["GoogleCred.email"] ?? "",
      accessToken: row["GoogleCred.accessToken"]!,
      storedAt: Number(row["GoogleCred.storedAt"] ?? Date.now()),
      calendarId: row["GoogleCred.calendarId"]?.trim() || undefined,
    }));
  // Keep the file fallback when Dgraph is empty so a wipe/query miss cannot erase a fresh token.
  if (!rows.length) return readFileBoard();
  writeFileBoard(rows);
  return rows;
}

export async function saveGoogleCred(cred: GoogleCred): Promise<void> {
  const all = await readAll();
  const previous = all.find((item) => item.recruiterId === cred.recruiterId);
  const calendarId = cred.calendarId?.trim() || previous?.calendarId;
  const next: GoogleCred = {
    ...previous,
    ...cred,
    storedAt: cred.storedAt || Date.now(),
    calendarId: calendarId || undefined,
  };
  const index = all.findIndex((item) => item.recruiterId === next.recruiterId);
  if (index >= 0) all[index] = next;
  else all.push(next);
  writeFileBoard(all);

  if (!dgraphConfigured()) return;
  await ensureSchema();
  const listed = await dgraphFetch("/query", {
    method: "POST",
    headers: { "content-type": "application/dql" },
    body: `{ q(func: eq(GoogleCred.recruiterId, ${JSON.stringify(next.recruiterId)})) { uid } }`,
  });
  const found = (await listed.json()) as { data?: { q?: { uid: string }[] } };
  const uid = found.data?.q?.[0]?.uid ?? `_:gcal${next.recruiterId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const response = await dgraphFetch("/mutate?commitNow=true", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      set: [{
        uid,
        "dgraph.type": "GoogleCred",
        "GoogleCred.recruiterId": next.recruiterId,
        "GoogleCred.email": next.email,
        "GoogleCred.accessToken": next.accessToken,
        "GoogleCred.storedAt": next.storedAt,
        "GoogleCred.calendarId": next.calendarId ?? "",
      }],
    }),
  });
  if (!response.ok) {
    console.error(JSON.stringify({ type: "gcal.cred_mutate_failed", status: response.status }));
  }
}

export async function getGoogleCred(recruiterId: string): Promise<GoogleCred | undefined> {
  const all = await readAll();
  return all.find((item) => item.recruiterId === recruiterId);
}

export async function deleteGoogleCred(recruiterId: string): Promise<void> {
  const all = (await readAll()).filter((item) => item.recruiterId !== recruiterId);
  writeFileBoard(all);
  if (!dgraphConfigured()) return;
  await ensureSchema();
  const listed = await dgraphFetch("/query", {
    method: "POST",
    headers: { "content-type": "application/dql" },
    body: `{ q(func: eq(GoogleCred.recruiterId, ${JSON.stringify(recruiterId)})) { uid } }`,
  });
  const found = (await listed.json()) as { data?: { q?: { uid: string }[] } };
  const uids = found.data?.q ?? [];
  if (!uids.length) return;
  await dgraphFetch("/mutate?commitNow=true", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ delete: uids.map((row) => ({ uid: row.uid })) }),
  });
}
