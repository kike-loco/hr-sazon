import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  applyProfileForm,
  blankProfile,
  normalizeStatus,
  runTurn,
  silenceDue,
  type Candidate,
  type InvitedBy,
  type Profile,
  type Status,
} from "@sazon/screening";
import { ORGANIZATION_ID } from "./auth";
import { buildDemoCandidates } from "./demo-candidates";
import { dgraphConfigured, dgraphFetch } from "./dgraph";
import { statusRequiresJob } from "./status";

export type Owner = { recruiterId: string; organizationId: string; invitedBy?: InvitedBy };

function claim(candidate: Candidate, owner?: Owner) {
  if (!owner || candidate.recruiterId) return;
  candidate.recruiterId = owner.recruiterId;
  candidate.organizationId = owner.organizationId || ORGANIZATION_ID;
  if (owner.invitedBy) candidate.invitedBy = owner.invitedBy;
}

type Board = { candidates: Candidate[] };

const file = resolve(process.env.STORE_PATH ?? "data/store.json");

const schema = `
Candidate.id: string @index(exact) .
Candidate.token: string @index(exact) .
Candidate.status: string @index(exact) .
Candidate.payload: string .
`.trim();

let schemaReady: Promise<void> | null = null;

function ensureSchema(): Promise<void> {
  if (!dgraphConfigured()) return Promise.resolve();
  // ACL service users cannot alter schema; `dgraph-acl-init` applies it as groot.
  if (process.env.DGRAPH_USER?.trim()) {
    schemaReady ??= Promise.resolve();
    return schemaReady;
  }
  schemaReady ??= dgraphFetch("/alter", {
    method: "POST",
    headers: { "content-type": "application/rdf" },
    body: schema,
  }).then((response) => {
    if (!response.ok) throw new Error(`dgraph alter ${response.status}`);
  });
  return schemaReady;
}

async function dgraphQuery(query: string): Promise<{ uid: string; payload: string }[]> {
  await ensureSchema();
  const response = await dgraphFetch("/query", {
    method: "POST",
    headers: { "content-type": "application/dql" },
    body: query,
  });
  if (!response.ok) throw new Error(`dgraph query ${response.status}`);
  const body = (await response.json()) as { data?: { q?: { uid: string; "Candidate.payload": string }[] } };
  return (body.data?.q ?? []).map((row) => ({ uid: row.uid, payload: row["Candidate.payload"] }));
}

function hydrateCandidate(raw: Candidate): Candidate {
  return { ...raw, status: normalizeStatus(raw.status) };
}

async function readAll(): Promise<Candidate[]> {
  if (!dgraphConfigured()) {
    if (!existsSync(file)) return [];
    return (JSON.parse(readFileSync(file, "utf8")) as Board).candidates.map(hydrateCandidate);
  }
  const rows = await dgraphQuery("{ q(func: type(Candidate)) { uid Candidate.payload } }");
  return rows.map((row) => hydrateCandidate(JSON.parse(row.payload) as Candidate));
}

async function writeAll(candidates: Candidate[]) {
  if (!dgraphConfigured()) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ candidates }, null, 2));
    return;
  }
  await ensureSchema();
  const responseIds = await dgraphFetch("/query", {
    method: "POST",
    headers: { "content-type": "application/dql" },
    body: "{ q(func: type(Candidate)) { uid id: Candidate.id } }",
  });
  const listed = (await responseIds.json()) as { data?: { q?: { uid: string; id: string }[] } };
  const byId = new Map((listed.data?.q ?? []).map((row) => [row.id, row.uid]));
  const set = candidates.map((candidate) => ({
    uid: byId.get(candidate.id) ?? `_:${candidate.id.replace(/-/g, "")}`,
    "dgraph.type": "Candidate",
    "Candidate.id": candidate.id,
    "Candidate.token": candidate.token,
    "Candidate.status": candidate.status,
    "Candidate.payload": JSON.stringify(candidate),
  }));
  const response = await dgraphFetch("/mutate?commitNow=true", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ set }),
  });
  if (!response.ok) throw new Error(`dgraph mutate ${response.status}`);
}

async function save(candidate: Candidate) {
  const candidates = await readAll();
  const index = candidates.findIndex((item) => item.id === candidate.id);
  if (index === -1) candidates.push(candidate);
  else candidates[index] = candidate;
  await writeAll(candidates);
}

function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return "";
  return `+${digits}`;
}

async function sendWhatsApp(phone: string, text: string): Promise<boolean> {
  const url = process.env.WHATSAPP_BRIDGE_URL;
  if (!url) return false;
  const token = process.env.WHATSAPP_BRIDGE_TOKEN ?? "";
  const response = await fetch(`${url.replace(/\/$/, "")}/send`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ to: phone, text }),
  }).catch(() => null);
  return Boolean(response?.ok);
}

export async function flushInvites(): Promise<void> {
  const candidates = await readAll();
  let changed = false;
  for (const candidate of candidates) {
    if (candidate.invitePending && candidate.phone) {
      const text = [...candidate.messages].reverse().find((message) => message.role === "assistant" && !message.revoked)?.body;
      if (text && await sendWhatsApp(candidate.phone, text)) {
        candidate.invitePending = false;
        candidate.updatedAt = new Date().toISOString();
        changed = true;
      }
    }
    const queued = candidate.waOutbox ?? [];
    if (!queued.length || !candidate.phone) continue;
    const rest: string[] = [];
    for (const text of queued) {
      if (await sendWhatsApp(candidate.phone, text)) {
        candidate.messages.push({ role: "assistant", body: text, at: new Date().toISOString() });
        changed = true;
      } else {
        rest.push(text);
      }
    }
    if (rest.length !== queued.length) {
      candidate.waOutbox = rest;
      candidate.updatedAt = new Date().toISOString();
      changed = true;
    }
  }
  if (changed) await writeAll(candidates);
}

export async function messageOnWhatsApp(
  id: string,
  text: string,
): Promise<{ candidate: Candidate; sent: boolean; pending: boolean } | { error: "text" | "missing" | "phone" }> {
  const body = text.trim();
  if (!body) return { error: "text" };
  const candidate = await getCandidate(id);
  if (!candidate) return { error: "missing" };
  if (!candidate.phone) return { error: "phone" };
  const sent = await sendWhatsApp(candidate.phone, body);
  const now = new Date().toISOString();
  if (sent) candidate.messages.push({ role: "assistant", body, at: now });
  else candidate.waOutbox = [...(candidate.waOutbox ?? []), body];
  candidate.updatedAt = now;
  await save(candidate);
  return { candidate, sent, pending: !sent };
}

async function ensureLocalDemoCandidates(recruiterId: string): Promise<void> {
  // File-store local only: keep deterministic dummy people so avatars have faces to show.
  if (dgraphConfigured() || process.env.PLAYWRIGHT === "1" || process.env.STORE_PATH?.includes("e2e")) {
    return;
  }
  const all = await readAll();
  const demos = buildDemoCandidates(recruiterId);
  const existingIds = new Set(all.map((candidate) => candidate.id));
  const missing = demos.filter((demo) => !existingIds.has(demo.id));
  if (!missing.length) {
    // Re-home demos created for another recruiter onto the current session.
    let changed = false;
    for (const candidate of all) {
      if (!candidate.id.startsWith("demo-") || candidate.recruiterId === recruiterId) continue;
      candidate.recruiterId = recruiterId;
      candidate.organizationId = ORGANIZATION_ID;
      changed = true;
    }
    if (changed) await writeAll(all);
    return;
  }
  await writeAll([...all, ...missing]);
}

export async function listCandidates(recruiterId: string): Promise<Candidate[]> {
  await flushInvites();
  await ensureLocalDemoCandidates(recruiterId);
  return (await readAll())
    .filter((candidate) => candidate.recruiterId === recruiterId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function inviteCandidate(phone: string, by: InvitedBy): Promise<{ candidate: Candidate; sent: boolean } | undefined> {
  const normalized = normalizePhone(phone);
  if (!normalized) return undefined;
  const existing = (await readAll()).find((item) => item.phone === normalized);
  const candidate = existing ?? (await createCandidate("whatsapp", normalized));
  // No auto opener: recruiters start the thread; invite only places the person on the board.
  candidate.channel = "whatsapp";
  candidate.phone = normalized;
  if (candidate.status === "sourcing" || !existing) candidate.status = "contacted";
  candidate.invitedBy = by;
  candidate.recruiterId = by.uid;
  candidate.organizationId = ORGANIZATION_ID;
  candidate.invitePending = false;
  candidate.updatedAt = new Date().toISOString();
  await save(candidate);
  return { candidate, sent: true };
}

export async function getCandidate(id: string): Promise<Candidate | undefined> {
  return (await readAll()).find((candidate) => candidate.id === id);
}

export async function byToken(token: string): Promise<Candidate | undefined> {
  return (await readAll()).find((candidate) => candidate.token === token);
}

export async function createCandidate(channel: "web" | "whatsapp", phone?: string, owner?: Owner): Promise<Candidate> {
  const now = new Date().toISOString();
  const candidate: Candidate = {
    id: randomUUID(),
    clientSlug: "grupo-sazon",
    organizationId: owner?.organizationId,
    recruiterId: owner?.recruiterId,
    invitedBy: owner?.invitedBy,
    channel,
    phone,
    language: "es",
    status: channel === "whatsapp" ? "contacted" : "screening",
    profile: blankProfile(),
    messages: [],
    token: randomBytes(16).toString("hex"),
    tokenActive: true,
    cadenceSalt: 1 + Math.floor(Math.random() * 30),
    pendingConfirm: null,
    awaiting: "fullName",
    summary: "",
    slots: [],
    emotion: "neutral",
    nudgeSent: false,
    createdAt: now,
    updatedAt: now,
  };
  await save(candidate);
  return candidate;
}

async function throughAgent(candidate: Candidate, text: string): Promise<Candidate> {
  const url = process.env.MASTRA_URL || process.env.AGENT_URL;
  if (!url) return runTurn(candidate, text, new Date(), process.env.PUBLIC_ORIGIN).candidate;
  const response = await fetch(`${url.replace(/\/$/, "")}/turn`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ candidate, text, origin: process.env.PUBLIC_ORIGIN }),
  });
  if (!response.ok) throw new Error("agent");
  const body = (await response.json()) as { candidate: Candidate };
  return body.candidate;
}

export async function speak(id: string | undefined, text: string, channel: "web" | "whatsapp", phone?: string, owner?: Owner) {
  const existing = (id && (await getCandidate(id))) || (phone && (await readAll()).find((item) => item.phone === phone));
  const candidate = existing || (await createCandidate(channel, phone, owner));
  claim(candidate, owner);
  let next: Candidate;
  try {
    next = await throughAgent(candidate, text);
  } catch {
    next = runTurn(candidate, text, new Date(), process.env.PUBLIC_ORIGIN).candidate;
  }
  await save(next);
  return next;
}

export type MoveCandidateResult =
  | { ok: true; candidate: Candidate }
  | { ok: false; error: "missing" | "job" };

export async function moveCandidate(id: string, status: Status, manualReason?: string): Promise<MoveCandidateResult> {
  const candidate = await getCandidate(id);
  if (!candidate) return { ok: false, error: "missing" };
  if (statusRequiresJob(status) && !candidate.jobId?.trim()) {
    return { ok: false, error: "job" };
  }
  const next = {
    ...candidate,
    status,
    manualReason: manualReason || candidate.manualReason,
    reason: status === "rejected" ? manualReason || candidate.reason || "manual" : candidate.reason,
    updatedAt: new Date().toISOString(),
  };
  await save(next);
  return { ok: true, candidate: next };
}

export async function assignCandidateJob(
  id: string,
  jobId: string | null,
): Promise<Candidate | undefined> {
  const candidate = await getCandidate(id);
  if (!candidate) return undefined;
  const next: Candidate = {
    ...candidate,
    updatedAt: new Date().toISOString(),
  };
  if (jobId?.trim()) next.jobId = jobId.trim();
  else delete next.jobId;
  await save(next);
  return next;
}

export async function saveForm(token: string, profile: Partial<Profile>): Promise<Candidate | "dead" | undefined> {
  const candidate = await byToken(token);
  if (!candidate) return undefined;
  if (!candidate.tokenActive) return "dead";
  const next = applyProfileForm(candidate, profile, new Date());
  await save(next);
  return next;
}

export async function sweep(now = new Date()): Promise<number> {
  const candidates = await readAll();
  let moved = 0;
  for (const candidate of candidates) {
    if (!silenceDue(candidate, now)) continue;
    if (!candidate.nudgeSent) {
      candidate.nudgeSent = true;
      candidate.updatedAt = now.toISOString();
      moved += 1;
      continue;
    }
    candidate.status = "on_hold";
    candidate.updatedAt = now.toISOString();
    moved += 1;
  }
  if (moved) await writeAll(candidates);
  return moved;
}
