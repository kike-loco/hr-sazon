import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  applyFichaFields,
  applyProfileForm,
  blankProfile,
  composeFullName,
  extractProfileRequireable,
  isForwardStatusMove,
  mergeProfileRequireable,
  missingRequiredProfileFields,
  normalizeRequiredFields,
  normalizeRequiredProfileFields,
  normalizeStatus,
  pickSlot,
  runTurn,
  silenceDue,
  type Candidate,
  type InvitedBy,
  type Profile,
  type ProfileRequireableField,
  type Status,
} from "@sazon/screening";
import { ORGANIZATION_ID } from "./auth";
import {
  audioConfirmReply,
  audioDeniedReply,
  isAudioAffirmation,
  isAudioDenial,
} from "./audio-confirm";
import { bridgeSend, bridgeSendWithCadence } from "./bridge";
import { buildDemoCandidates } from "./demo-candidates";
import { dgraphConfigured, dgraphFetch } from "./dgraph";
import { createInterviewEvent } from "./google-calendar";
import { getGoogleCred } from "./google-cred-store";
import {
  appendAssistantMessage,
  appendUserMessage,
  jobChangeNotifyMessage,
  planAutoSilence,
  positionFilledNotifyMessage,
  requiredProfileAskMessage,
  requiredProfileThanksMessage,
  silenceNudgeText,
  statusNotifyMessage,
} from "./auto-mode";
import { effectiveRequiredFields } from "./job-requirements";
import { isJobAssignable, type Job } from "./jobs";
import { getJob } from "./jobs-store";
import { isLikelyWaLid, normalizePhone, phonesMatch } from "./phone";
import { statusRequiresJob } from "./status";
import {
  sttFailReply,
  transcribeInboundAudio,
  type InboundAudioPayload,
} from "./transcribe-audio";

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
  const requiredProfileFields = normalizeRequiredProfileFields(raw.requiredProfileFields);
  const requiredFields = Array.isArray(raw.requiredFields)
    ? normalizeRequiredFields(raw.requiredFields)
    : undefined;
  return {
    ...raw,
    status: normalizeStatus(raw.status),
    ...(requiredProfileFields.length ? { requiredProfileFields } : { requiredProfileFields: undefined }),
    ...(requiredFields ? { requiredFields } : { requiredFields: undefined }),
  };
}

/** Apply CD free-text into marked profile fields; optionally thank / re-ask in auto mode. */
function applyRequiredProfileFromCdText(candidate: Candidate, text: string): Candidate {
  const missingBefore = missingRequiredProfileFields(candidate);
  if (!missingBefore.length) return candidate;
  const patch = extractProfileRequireable(text);
  if (!Object.keys(patch).length) return candidate;
  let next: Candidate = {
    ...candidate,
    profile: mergeProfileRequireable(candidate.profile, patch),
    updatedAt: new Date().toISOString(),
  };
  const missingAfter = missingRequiredProfileFields(next);
  if (!next.autoMode || missingAfter.length >= missingBefore.length) return next;
  const body = missingAfter.length === 0
    ? requiredProfileThanksMessage()
    : requiredProfileAskMessage(missingAfter);
  const last = next.messages[next.messages.length - 1];
  if (last?.role === "assistant" && last.body.trim() === body.trim()) return next;
  return appendAssistantMessage(next, body);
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

/** Persist a candidate (sim / admin helpers). */
export async function writeCandidateForSim(candidate: Candidate): Promise<Candidate> {
  await save(candidate);
  return candidate;
}

async function save(candidate: Candidate) {
  const candidates = await readAll();
  const index = candidates.findIndex((item) => item.id === candidate.id);
  if (index === -1) candidates.push(candidate);
  else candidates[index] = candidate;
  await writeAll(candidates);
}

export async function deleteCandidate(id: string): Promise<{ ok: true } | { ok: false; error: "missing" }> {
  const candidate = await getCandidate(id);
  if (!candidate) return { ok: false, error: "missing" };
  await deleteCandidatesById([id]);
  return { ok: true };
}

async function deleteCandidatesById(ids: string[]) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return;
  if (!dgraphConfigured()) {
    const keep = new Set(unique);
    const next = (await readAll()).filter((item) => !keep.has(item.id));
    await writeAll(next);
    return;
  }
  await ensureSchema();
  const responseIds = await dgraphFetch("/query", {
    method: "POST",
    headers: { "content-type": "application/dql" },
    body: "{ q(func: type(Candidate)) { uid id: Candidate.id } }",
  });
  const listed = (await responseIds.json()) as { data?: { q?: { uid: string; id: string }[] } };
  const uids = (listed.data?.q ?? []).filter((row) => unique.includes(row.id)).map((row) => row.uid);
  if (!uids.length) return;
  const response = await dgraphFetch("/mutate?commitNow=true", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ delete: uids.map((uid) => ({ uid })) }),
  });
  if (!response.ok) throw new Error(`dgraph delete ${response.status}`);
}

async function sendWhatsApp(phone: string, text: string, recruiterId?: string): Promise<boolean> {
  if (!recruiterId) return false;
  return bridgeSend(recruiterId, phone, text);
}

export async function flushInvites(): Promise<void> {
  const candidates = await readAll();
  let changed = false;
  for (const candidate of candidates) {
    if (candidate.invitePending && candidate.phone) {
      const text = [...candidate.messages].reverse().find((message) => message.role === "assistant" && !message.revoked)?.body;
      const ownerId = candidate.recruiterId;
      if (text && ownerId && await sendWhatsApp(candidate.phone, text, ownerId)) {
        candidate.invitePending = false;
        candidate.updatedAt = new Date().toISOString();
        changed = true;
      }
    }
    const queued = candidate.waOutbox ?? [];
    if (!queued.length || !candidate.phone || !candidate.recruiterId) continue;
    const rest: string[] = [];
    for (const text of queued) {
      if (await sendWhatsApp(candidate.phone, text, candidate.recruiterId)) {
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
  const sent = await sendWhatsApp(candidate.phone, body, candidate.recruiterId);
  const now = new Date().toISOString();
  if (sent) candidate.messages.push({ role: "assistant", body, at: now });
  else candidate.waOutbox = [...(candidate.waOutbox ?? []), body];
  candidate.updatedAt = now;
  await save(candidate);
  return { candidate, sent, pending: !sent };
}

/** Drop seeded / auto openers so every thread starts empty until a recruiter writes. */
function stripAutoOpeners(candidate: Candidate): boolean {
  const before = candidate.messages.length;
  candidate.messages = candidate.messages.filter((message) => {
    if (message.role !== "assistant") return true;
    const body = message.body.toLowerCase();
    return !(
      body.includes("soy nuria")
      || body.includes("i'm nuria")
      || body.includes("i’m nuria")
      || body.startsWith("hola, soy nuria")
      || body.startsWith("hi, i'm nuria")
    );
  });
  return candidate.messages.length !== before;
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
  let changed = false;
  for (const candidate of all) {
    if (stripAutoOpeners(candidate)) changed = true;
    // Demos keep empty threads — clear any leftover seed openers entirely.
    if (candidate.id.startsWith("demo-") && candidate.messages.length) {
      candidate.messages = [];
      changed = true;
    }
    if (candidate.id.startsWith("demo-") && candidate.recruiterId !== recruiterId) {
      candidate.recruiterId = recruiterId;
      candidate.organizationId = ORGANIZATION_ID;
      changed = true;
    }
  }
  if (missing.length) {
    await writeAll([...all, ...missing]);
    return;
  }
  if (changed) await writeAll(all);
}

export async function listCandidates(recruiterId: string): Promise<Candidate[]> {
  await flushInvites();
  await ensureLocalDemoCandidates(recruiterId);
  const all = await readAll();
  const ghosts = all.filter((candidate) => candidate.recruiterId === recruiterId && isLikelyWaLid(candidate.phone));
  if (ghosts.length) await deleteCandidatesById(ghosts.map((candidate) => candidate.id));
  return all
    .filter((candidate) => candidate.recruiterId === recruiterId && !isLikelyWaLid(candidate.phone))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function inviteCandidate(phone: string, by: InvitedBy): Promise<{ candidate: Candidate; sent: boolean } | undefined> {
  const trimmed = phone.trim();
  const normalized = trimmed ? normalizePhone(trimmed) : undefined;
  if (trimmed && !normalized) return undefined;
  if (!normalized) {
    const candidate = await createCandidate("web", undefined, {
      recruiterId: by.uid,
      organizationId: ORGANIZATION_ID,
      invitedBy: by,
    });
    candidate.status = "sourcing";
    candidate.updatedAt = new Date().toISOString();
    await save(candidate);
    return { candidate, sent: false };
  }
  const existing = (await readAll()).find((item) => phonesMatch(item.phone, normalized));
  const candidate = existing ?? (await createCandidate("whatsapp", normalized));
  // No auto opener: recruiters start the thread; invite only places the person on the board.
  candidate.channel = "whatsapp";
  candidate.phone = normalized;
  if (!existing) candidate.status = "sourcing";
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
    status: channel === "whatsapp" ? "sourcing" : "screening",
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

export type ManualCreateInput = {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
};

/** Recruiter creates a sourcing candidate without requiring WhatsApp. */
export async function createManualCandidate(
  input: ManualCreateInput,
  by: InvitedBy,
): Promise<Candidate | undefined> {
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const email = input.email.trim();
  if (!firstName || !lastName || !email) return undefined;
  const phone = input.phone?.trim() ? normalizePhone(input.phone) : undefined;
  if (input.phone?.trim() && !phone) return undefined;
  const candidate = await createCandidate(phone ? "whatsapp" : "web", phone, {
    recruiterId: by.uid,
    organizationId: ORGANIZATION_ID,
    invitedBy: by,
  });
  candidate.status = "sourcing";
  candidate.profile = {
    ...candidate.profile,
    firstName,
    lastName,
    fullName: composeFullName(firstName, lastName),
    email,
  };
  candidate.summary = candidate.profile.fullName ?? "";
  candidate.updatedAt = new Date().toISOString();
  await save(candidate);
  return candidate;
}

type AgentTurnResult = {
  candidate: Candidate;
  reply?: string;
  cadence?: { thinkMs: number; typeMs: number; text: string };
  confirmStage?: string;
};

async function resolveJobRequiredFields(candidate: Candidate): Promise<Job["requiredFields"] | undefined> {
  const jobId = candidate.jobId?.trim();
  if (!jobId) return undefined;
  const job = await getJob(jobId);
  return effectiveRequiredFields(candidate.requiredFields, job?.requiredFields);
}

async function resolveJobContext(candidate: Candidate): Promise<{ title?: string; notes?: string }> {
  const jobId = candidate.jobId?.trim();
  if (!jobId) return {};
  const job = await getJob(jobId);
  if (!job) return {};
  return {
    title: job.title?.trim() || undefined,
    notes: [job.location, job.employmentType, job.notes].filter(Boolean).join(" · ") || undefined,
  };
}

type AgentEventKind =
  | "turn"
  | "kickoff"
  | "status_change"
  | "job_change"
  | "silence_nudge"
  | "required_ask"
  | "position_filled";

/** If the remote agent missed NL slot pick, apply local pickSlot. */
function ensureInterviewSlot(before: Candidate, after: Candidate, text: string): Candidate {
  if (after.interviewSlot?.trim()) return after;
  if (before.interviewSlot?.trim()) return after;
  const slots = after.slots?.length ? after.slots : before.slots;
  if (!slots?.length) return after;
  const interviewStatuses = new Set(["hr_interview", "technical_interview", "final_interview"]);
  if (!interviewStatuses.has(after.status) && !interviewStatuses.has(before.status)) return after;
  const chosen = pickSlot(text, slots);
  if (!chosen) return after;
  return { ...after, interviewSlot: chosen, slots: [...slots] };
}

/** When NL confirms a slot, create a Google Calendar invite for the owning recruiter. */
async function maybeCreateInterviewInvite(
  before: Candidate,
  after: Candidate,
): Promise<Candidate> {
  const slot = after.interviewSlot?.trim();
  if (!slot || slot === before.interviewSlot?.trim()) return after;
  const recruiterId = after.recruiterId?.trim();
  if (!recruiterId) return after;

  const cred = await getGoogleCred(recruiterId);
  const recruiterEmail = cred?.email?.trim();
  if (!recruiterEmail || !cred?.accessToken) {
    console.error(JSON.stringify({
      type: "gcal.invite_skipped",
      reason: "no_cred",
      candidateId: after.id,
      recruiterId,
    }));
    return after;
  }

  const name = after.profile.fullName
    || composeFullName(after.profile.firstName, after.profile.lastName)
    || after.phone
    || after.id;
  const result = await createInterviewEvent({
    recruiterId,
    recruiterEmail,
    accessToken: cred.accessToken,
    candidateName: name,
    candidateEmail: after.profile.email,
    slot,
  });
  if (!result.ok) {
    console.error(JSON.stringify({
      type: "gcal.invite_failed",
      candidateId: after.id,
      recruiterId,
      error: result.error,
    }));
    return after;
  }
  console.info(JSON.stringify({
    type: "gcal.invite_created",
    candidateId: after.id,
    recruiterId,
    eventId: result.eventId,
  }));
  return after;
}

function localAgentTurn(candidate: Candidate, text: string): AgentTurnResult {
  // runTurn always pushes the user turn; if caller already appended it, strip first.
  const trimmed = text.trim();
  const last = candidate.messages[candidate.messages.length - 1];
  const base =
    last?.role === "user" && last.body.trim() === trimmed
      ? { ...candidate, messages: candidate.messages.slice(0, -1) }
      : candidate;
  const local = runTurn(base, text, new Date(), process.env.PUBLIC_ORIGIN);
  return {
    candidate: local.candidate,
    reply: local.cadence.text,
    cadence: local.cadence,
    confirmStage: "fallback",
  };
}

async function throughAgent(
  candidate: Candidate,
  text: string,
  options?: {
    channel?: string;
    skipReply?: boolean;
    eventKind?: AgentEventKind;
    eventPayload?: string;
  },
): Promise<AgentTurnResult> {
  const url = process.env.MASTRA_URL || process.env.AGENT_URL;
  const jobRequiredFields = await resolveJobRequiredFields(candidate);
  const jobContext = await resolveJobContext(candidate);
  const eventKind = options?.eventKind ?? "turn";
  if (!url) {
    if (options?.skipReply) return { candidate };
    if (eventKind !== "turn") {
      // Local fallback without agent: still avoid the old cold “seguimiento” line.
      const title = jobContext.title || "la vacante";
      const reply =
        eventKind === "kickoff"
          ? `hola, soy Nuria de Grupo Sazón. te escribo por ${title}: es un proceso de recruiting. ¿sigues interesado/a y tienes un momento para unos datos?`
          : eventKind === "status_change"
            ? statusNotifyMessage((options?.eventPayload || candidate.status) as Candidate["status"])
            : eventKind === "job_change"
              ? jobChangeNotifyMessage(options?.eventPayload || jobContext.title)
              : eventKind === "silence_nudge"
                ? silenceNudgeText(options?.eventPayload === "2" ? 2 : 1)
                : eventKind === "required_ask"
                  ? requiredProfileAskMessage(
                    (options?.eventPayload || "").split(",").filter(Boolean) as never[],
                  ) || `para seguir con ${title} me faltan unos datos del perfil`
                  : positionFilledNotifyMessage();
      return { candidate, reply };
    }
    return localAgentTurn(candidate, text);
  }
  try {
    const response = await fetch(`${url.replace(/\/$/, "")}/turn`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        candidate,
        text: eventKind === "turn" ? text : "",
        origin: process.env.PUBLIC_ORIGIN,
        channel: options?.channel ?? candidate.channel,
        skipReply: options?.skipReply === true,
        jobRequiredFields,
        jobTitle: jobContext.title,
        jobNotes: jobContext.notes,
        eventKind,
        eventPayload: options?.eventPayload,
      }),
      signal: AbortSignal.timeout(55_000),
    });
    if (!response.ok) {
      console.error(JSON.stringify({
        type: "agent.turn_http_error",
        status: response.status,
        candidateId: candidate.id,
      }));
      if (options?.skipReply) return { candidate };
      if (eventKind !== "turn") {
        const title = jobContext.title || "la vacante";
        return {
          candidate,
          reply: `hola, soy Nuria de Grupo Sazón. te escribo por ${title}. ¿sigues interesado/a?`,
        };
      }
      return localAgentTurn(candidate, text);
    }
    const body = (await response.json()) as AgentTurnResult;
    const reply = (body.reply ?? body.cadence?.text ?? "").trim();
    if (!reply && !options?.skipReply) {
      console.error(JSON.stringify({
        type: "agent.turn_empty_reply",
        candidateId: candidate.id,
        confirmStage: body.confirmStage,
      }));
      if (eventKind !== "turn") {
        const title = jobContext.title || "la vacante";
        return {
          candidate: body.candidate ?? candidate,
          reply: `hola, soy Nuria de Grupo Sazón. te escribo por ${title}. ¿sigues interesado/a?`,
        };
      }
      return localAgentTurn(candidate, text);
    }
    return {
      candidate: body.candidate ?? candidate,
      reply: body.reply,
      cadence: body.cadence,
      confirmStage: body.confirmStage,
    };
  } catch (error) {
    console.error(JSON.stringify({
      type: "agent.turn_failed",
      candidateId: candidate.id,
      error: error instanceof Error ? error.message : String(error),
    }));
    if (options?.skipReply) return { candidate };
    if (eventKind !== "turn") {
      const title = jobContext.title || "la vacante";
      return {
        candidate,
        reply: `hola, soy Nuria de Grupo Sazón. te escribo por ${title}. ¿sigues interesado/a?`,
      };
    }
    return localAgentTurn(candidate, text);
  }
}

export async function speak(id: string | undefined, text: string, channel: "web" | "whatsapp", phone?: string, owner?: Owner) {
  const normalizedInbound = phone ? normalizePhone(phone) || phone : undefined;
  const existing =
    (id && (await getCandidate(id)))
    || (normalizedInbound
      && (await readAll()).find((item) => phonesMatch(item.phone, normalizedInbound)));
  const candidate = existing || (await createCandidate(channel, normalizedInbound || phone, owner));
  claim(candidate, owner);
  let next: Candidate;
  try {
    next = (await throughAgent(candidate, text)).candidate;
  } catch {
    next = runTurn(candidate, text, new Date(), process.env.PUBLIC_ORIGIN).candidate;
  }
  next = ensureInterviewSlot(candidate, next, text);
  next = await maybeCreateInterviewInvite(candidate, next);
  await save(next);
  return next;
}

async function deliverWaReply(
  candidate: Candidate,
  reply: string,
  cadence?: { thinkMs: number; typeMs: number; text: string },
): Promise<Candidate> {
  const text = reply.trim();
  if (!text) return candidate;
  let next = candidate;
  if (next.phone && next.recruiterId) {
    const plan = cadence ?? { thinkMs: 1_500, typeMs: 900, text };
    let sent = false;
    try {
      sent = await bridgeSendWithCadence(next.recruiterId, next.phone, text, plan);
    } catch (error) {
      console.error(JSON.stringify({
        type: "wa.inbound_send_failed",
        candidateId: candidate.id,
        error: error instanceof Error ? error.message : String(error),
      }));
      try {
        sent = await bridgeSend(next.recruiterId, next.phone, text);
      } catch (retryError) {
        console.error(JSON.stringify({
          type: "wa.inbound_send_retry_failed",
          candidateId: candidate.id,
          error: retryError instanceof Error ? retryError.message : String(retryError),
        }));
      }
    }
    const now = new Date().toISOString();
    if (sent) {
      const last = next.messages[next.messages.length - 1];
      const already = last?.role === "assistant" && last.body.trim() === text;
      if (!already) {
        next = {
          ...next,
          messages: [...next.messages, { role: "assistant", body: text, at: now }],
          updatedAt: now,
        };
      }
    } else {
      next = {
        ...next,
        waOutbox: [...(next.waOutbox ?? []), text],
        updatedAt: now,
      };
    }
  }
  await save(next);
  return next;
}

async function runScreeningTurn(candidate: Candidate, body: string): Promise<Candidate> {
  let turn: AgentTurnResult;
  try {
    turn = await throughAgent(candidate, body, { channel: "whatsapp" });
  } catch (error) {
    console.error(JSON.stringify({
      type: "wa.inbound_agent_fatal",
      candidateId: candidate.id,
      error: error instanceof Error ? error.message : String(error),
    }));
    turn = localAgentTurn(candidate, body);
  }
  let next = ensureInterviewSlot(candidate, turn.candidate, body);
  next = applyRequiredProfileFromCdText(next, body);
  next = await maybeCreateInterviewInvite(candidate, next);
  let reply = (turn.reply ?? turn.cadence?.text ?? "").trim();
  if (next.interviewSlot && next.interviewSlot !== candidate.interviewSlot) {
    const es = next.language !== "en";
    const confirm = es
      ? `perfecto, te aparto ${next.interviewSlot}. el equipo te manda la invitación al calendario.`
      : `perfect, holding ${next.interviewSlot}. the team will send the calendar invite.`;
    if (!/aparto|holding|invitaci/i.test(reply)) reply = confirm;
  }
  if (!reply) {
    console.error(JSON.stringify({
      type: "wa.inbound_empty_reply",
      candidateId: candidate.id,
      confirmStage: turn.confirmStage,
    }));
    await save(next);
    return next;
  }
  const cadence = turn.confirmStage === "fallback"
    ? { thinkMs: 1_200, typeMs: 900, text: reply }
    : (turn.cadence ?? { thinkMs: 2_000, typeMs: 1_200, text: reply });
  return deliverWaReply(next, reply, { ...cadence, text: reply });
}

export type ReceiveWhatsAppOptions = {
  audio?: InboundAudioPayload | null;
};

/**
 * Inbound WhatsApp: text and/or voice note. Audio is transcribed then gated by
 * confirm_audio (pendingAudioTranscript) before the screening graph runs.
 */
export async function receiveWhatsAppMessage(
  phone: string,
  text: string,
  owner: Owner,
  options?: ReceiveWhatsAppOptions,
): Promise<Candidate> {
  let body = text.trim();
  const audio = options?.audio ?? null;
  if (isLikelyWaLid(phone)) {
    throw new Error("phone");
  }
  const normalized = phone.trim() ? normalizePhone(phone) : "";
  if (!normalized) {
    throw new Error("phone");
  }
  const all = await readAll();
  const existing = all.find((item) => phonesMatch(item.phone, normalized));
  let candidate = existing ?? (await createCandidate("whatsapp", normalized, owner));
  claim(candidate, owner);
  candidate.channel = "whatsapp";
  candidate.phone = normalized;

  // Drop accidental LID ghost cards for this recruiter (e.g. +508… from @lid).
  const ghostIds = all
    .filter((item) => item.recruiterId === owner.recruiterId && isLikelyWaLid(item.phone))
    .map((item) => item.id);
  if (ghostIds.length) await deleteCandidatesById(ghostIds);

  // --- New audio note: STT → confirm gate (no screening yet) ---
  if (audio?.base64) {
    const stt = await transcribeInboundAudio(audio);
    const now = new Date().toISOString();
    if (!stt.ok) {
      console.error(JSON.stringify({
        type: "wa.stt_failed",
        candidateId: candidate.id,
        error: stt.error,
      }));
      candidate.messages.push({ role: "user", body: "[audio]", at: now });
      delete candidate.pendingAudioTranscript;
      delete candidate.pendingAudioAt;
      candidate.updatedAt = now;
      await save(candidate);
      return deliverWaReply(candidate, sttFailReply(), {
        thinkMs: 1_200,
        typeMs: 900,
        text: sttFailReply(),
      });
    }
    candidate.pendingAudioTranscript = stt.text;
    candidate.pendingAudioAt = now;
    candidate.messages.push({
      role: "user",
      body: `[audio] ${stt.text}`,
      at: now,
    });
    candidate.updatedAt = now;
    await save(candidate);
    const confirm = audioConfirmReply(stt.text);
    return deliverWaReply(candidate, confirm, {
      thinkMs: 1_500,
      typeMs: Math.min(4_000, 800 + confirm.length * 20),
      text: confirm,
    });
  }

  if (!body) {
    candidate.updatedAt = new Date().toISOString();
    await save(candidate);
    return candidate;
  }

  // --- Pending audio confirmation handling ---
  const pending = candidate.pendingAudioTranscript?.trim();
  if (pending) {
    const now = new Date().toISOString();
    if (isAudioAffirmation(body)) {
      candidate.messages.push({ role: "user", body, at: now });
      delete candidate.pendingAudioTranscript;
      delete candidate.pendingAudioAt;
      candidate.updatedAt = now;
      await save(candidate);
      // Apply the confirmed transcript to screening (not the bare "sí").
      candidate.messages.push({
        role: "user",
        body: pending,
        at: new Date().toISOString(),
      });
      candidate.updatedAt = new Date().toISOString();
      await save(candidate);
      return runScreeningTurn(candidate, pending);
    }
    if (isAudioDenial(body)) {
      candidate.messages.push({ role: "user", body, at: now });
      delete candidate.pendingAudioTranscript;
      delete candidate.pendingAudioAt;
      candidate.updatedAt = now;
      await save(candidate);
      const deny = audioDeniedReply();
      return deliverWaReply(candidate, deny, { thinkMs: 1_200, typeMs: 900, text: deny });
    }
    // Written correction: drop pending and screen the new text.
    delete candidate.pendingAudioTranscript;
    delete candidate.pendingAudioAt;
  }

  candidate.messages.push({
    role: "user",
    body,
    at: new Date().toISOString(),
  });
  candidate.updatedAt = new Date().toISOString();
  await save(candidate);
  return runScreeningTurn(candidate, body);
}

export type MoveCandidateResult =
  | { ok: true; candidate: Candidate }
  | { ok: false; error: "missing" | "job" | "required_fields"; missing?: ProfileRequireableField[] };

export async function moveCandidate(id: string, status: Status, manualReason?: string): Promise<MoveCandidateResult> {
  const candidate = await getCandidate(id);
  if (!candidate) return { ok: false, error: "missing" };
  if (statusRequiresJob(status) && !candidate.jobId?.trim()) {
    return { ok: false, error: "job" };
  }
  if (isForwardStatusMove(candidate.status, status)) {
    const missing = missingRequiredProfileFields(candidate);
    if (missing.length) {
      return { ok: false, error: "required_fields", missing };
    }
  }
  let next: Candidate = {
    ...candidate,
    status,
    manualReason: manualReason || candidate.manualReason,
    reason: status === "rejected" ? manualReason || candidate.reason || "manual" : candidate.reason,
    updatedAt: new Date().toISOString(),
  };
  if (next.autoMode) {
    const turn = await throughAgent(next, "", {
      channel: next.channel === "whatsapp" ? "whatsapp" : "web",
      eventKind: "status_change",
      eventPayload: status,
    });
    const body = (turn.reply ?? "").trim() || statusNotifyMessage(status);
    next = appendAssistantMessage(next, body);
    if (next.phone?.trim() && next.recruiterId) {
      await sendWhatsApp(next.phone, body, next.recruiterId).catch(() => false);
    }
  }
  await save(next);

  if (status === "hired" && next.jobId?.trim()) {
    await notifyOthersJobFilled(next.id, next.jobId.trim());
  }

  // Keep the job open after hire so the same posting can still be assigned to
  // other candidates. Recruiters mark roles filled/closed manually on /jobs.
  return { ok: true, candidate: next };
}

async function notifyOthersJobFilled(hiredId: string, jobId: string) {
  const all = await readAll();
  let changed = 0;
  for (let i = 0; i < all.length; i += 1) {
    const c = all[i];
    if (c.id === hiredId) continue;
    if (c.jobId !== jobId) continue;
    if (!c.autoMode) continue;
    if (c.status === "hired" || c.status === "rejected") continue;
    const turn = await throughAgent(c, "", {
      channel: c.channel === "whatsapp" ? "whatsapp" : "web",
      eventKind: "position_filled",
    });
    const body = (turn.reply ?? "").trim() || positionFilledNotifyMessage();
    let next = appendAssistantMessage(c, body);
    next = {
      ...next,
      status: "rejected",
      reason: "position_filled",
      manualReason: "posición cubierta por otro candidato",
      autoMode: false,
      updatedAt: new Date().toISOString(),
    };
    all[i] = next;
    changed += 1;
  }
  if (changed) await writeAll(all);
}

export type AssignJobResult =
  | { ok: true; candidate: Candidate }
  | { ok: false; error: "missing" | "job_unavailable" };

export async function assignCandidateJob(
  id: string,
  jobId: string | null,
): Promise<AssignJobResult> {
  const candidate = await getCandidate(id);
  if (!candidate) return { ok: false, error: "missing" };
  const trimmed = jobId?.trim() ?? "";
  if (trimmed) {
    const job = await getJob(trimmed);
    if (!job || !isJobAssignable(job)) {
      // Allow keeping the same already-linked job even if it became filled.
      if (candidate.jobId !== trimmed) return { ok: false, error: "job_unavailable" };
    }
  }
  const prevJob = candidate.jobId?.trim() ?? "";
  let next: Candidate = {
    ...candidate,
    updatedAt: new Date().toISOString(),
  };
  if (trimmed) {
    next.jobId = trimmed;
    const job = await getJob(trimmed);
    if (trimmed !== prevJob || !Array.isArray(candidate.requiredFields)) {
      next.requiredFields = effectiveRequiredFields(undefined, job?.requiredFields);
      next.seenRequiredFields = [];
    }
  } else {
    delete next.jobId;
    delete next.requiredFields;
  }

  if (candidate.autoMode && trimmed && trimmed !== prevJob) {
    const job = await getJob(trimmed);
    const turn = await throughAgent(next, "", {
      channel: next.channel === "whatsapp" ? "whatsapp" : "web",
      eventKind: "job_change",
      eventPayload: job?.title,
    });
    const body = (turn.reply ?? "").trim() || jobChangeNotifyMessage(job?.title);
    next = appendAssistantMessage(next, body);
  }

  await save(next);
  return { ok: true, candidate: next };
}

export async function setCandidateRequiredFields(
  id: string,
  requiredFields: unknown,
): Promise<UpdateFichaResult> {
  const candidate = await getCandidate(id);
  if (!candidate) return { ok: false, error: "missing" };
  if (!candidate.jobId?.trim()) return { ok: false, error: "missing" };
  const next: Candidate = {
    ...candidate,
    requiredFields: normalizeRequiredFields(requiredFields),
    seenRequiredFields: [],
    updatedAt: new Date().toISOString(),
  };
  await save(next);
  return { ok: true, candidate: next };
}

export async function setCandidateAutoMode(
  id: string,
  autoMode: boolean,
): Promise<UpdateFichaResult> {
  const candidate = await getCandidate(id);
  if (!candidate) return { ok: false, error: "missing" };
  const turningOn = autoMode && !candidate.autoMode;
  let next: Candidate = {
    ...candidate,
    autoMode,
    autoRetryCount: autoMode ? 0 : candidate.autoRetryCount,
    updatedAt: new Date().toISOString(),
  };
  if (turningOn) {
    // Pure AI kickoff: stage + conversation + job context via inbound graph (no fixed copy).
    const turn = await throughAgent(next, "", {
      channel: next.channel === "whatsapp" ? "whatsapp" : "web",
      eventKind: "kickoff",
    });
    const followUp = (turn.reply ?? "").trim();
    if (followUp) {
      next = appendAssistantMessage(next, followUp);
      if (next.phone?.trim() && next.recruiterId) {
        const sent = await sendWhatsApp(next.phone, followUp, next.recruiterId);
        if (!sent) {
          next = {
            ...next,
            waOutbox: [...(next.waOutbox ?? []), followUp],
            updatedAt: new Date().toISOString(),
          };
        }
      }
    }
  }
  await save(next);
  return { ok: true, candidate: next };
}

/**
 * In-app CD/RC message. User turns with autoMode run the agent (no WA).
 * Assistant turns are recruiter-authored (e.g. first greet).
 */
export async function postInAppMessage(
  id: string,
  input: { role: "user" | "assistant"; text: string },
): Promise<{ ok: true; candidate: Candidate; reply?: string } | { ok: false; error: "missing" | "empty" }> {
  const text = input.text.trim();
  if (!text) return { ok: false, error: "empty" };
  const candidate = await getCandidate(id);
  if (!candidate) return { ok: false, error: "missing" };

  if (input.role === "assistant") {
    const next = appendAssistantMessage(candidate, text);
    await save(next);
    return { ok: true, candidate: next };
  }

  let next = appendUserMessage(candidate, text);
  next = {
    ...next,
    autoRetryCount: 0,
    autoLastNudgeAt: undefined,
  };

  const profilePatch = extractProfileRequireable(text);
  const awaitingRequired = missingRequiredProfileFields(next).length > 0
    && Object.keys(profilePatch).length > 0;

  if (!next.autoMode) {
    next = applyRequiredProfileFromCdText(next, text);
    await save(next);
    return { ok: true, candidate: next };
  }

  // When the CD is answering marked-required ficha fields, skip the screening agent
  // and only collect + thank/re-ask.
  if (awaitingRequired) {
    next = applyRequiredProfileFromCdText(next, text);
    await save(next);
    const last = next.messages[next.messages.length - 1];
    return {
      ok: true,
      candidate: next,
      reply: last?.role === "assistant" ? last.body : undefined,
    };
  }

  const beforeInvite = next;
  try {
    const turn = await throughAgent(next, text, { channel: "web" });
    next = ensureInterviewSlot(beforeInvite, turn.candidate ?? next, text);
    next = {
      ...next,
      requiredProfileFields: beforeInvite.requiredProfileFields,
      profile: mergeProfileRequireable(next.profile, profilePatch),
    };
    next = await maybeCreateInterviewInvite(beforeInvite, next);
    const reply = (turn.reply ?? turn.cadence?.text ?? "").trim();
    const last = next.messages[next.messages.length - 1];
    const already =
      Boolean(reply)
      && last?.role === "assistant"
      && last.body.trim() === reply;
    if (reply && !already) {
      next = appendAssistantMessage(next, reply);
    }
    await save(next);
    return { ok: true, candidate: next, reply: reply || undefined };
  } catch {
    const local = localAgentTurn(next, text);
    next = ensureInterviewSlot(beforeInvite, local.candidate, text);
    next = {
      ...next,
      requiredProfileFields: beforeInvite.requiredProfileFields,
      profile: mergeProfileRequireable(next.profile, profilePatch),
    };
    next = await maybeCreateInterviewInvite(beforeInvite, next);
    const reply = (local.reply ?? "").trim();
    const last = next.messages[next.messages.length - 1];
    const already =
      Boolean(reply)
      && last?.role === "assistant"
      && last.body.trim() === reply;
    if (reply && !already) next = appendAssistantMessage(next, reply);
    await save(next);
    return { ok: true, candidate: next, reply: reply || undefined };
  }
}

export async function saveForm(token: string, profile: Partial<Profile>): Promise<Candidate | "dead" | undefined> {
  const candidate = await byToken(token);
  if (!candidate) return undefined;
  if (!candidate.tokenActive) return "dead";
  const next = applyProfileForm(candidate, profile, new Date());
  await save(next);
  return next;
}

export type UpdateFichaResult =
  | { ok: true; candidate: Candidate }
  | { ok: false; error: "missing" };

/** Recruiter-owned ficha fields (name, salary, notes) + optional required toggles. */
export async function updateCandidateFicha(
  id: string,
  form: Partial<Profile>,
  options?: { requiredProfileFields?: ProfileRequireableField[] },
): Promise<UpdateFichaResult> {
  const candidate = await getCandidate(id);
  if (!candidate) return { ok: false, error: "missing" };
  let next = applyFichaFields(candidate, form, new Date());
  if (options && "requiredProfileFields" in options) {
    const required = normalizeRequiredProfileFields(options.requiredProfileFields);
    next = {
      ...next,
      ...(required.length ? { requiredProfileFields: required } : { requiredProfileFields: undefined }),
    };
    if (!required.length) delete next.requiredProfileFields;
  }
  const missing = missingRequiredProfileFields(next);
  if (next.autoMode && missing.length) {
    const turn = await throughAgent(next, "", {
      channel: next.channel === "whatsapp" ? "whatsapp" : "web",
      eventKind: "required_ask",
      eventPayload: missing.join(","),
    });
    const ask = (turn.reply ?? "").trim() || requiredProfileAskMessage(missing);
    const last = next.messages[next.messages.length - 1];
    const already = last?.role === "assistant" && last.body.trim() === ask.trim();
    if (ask && !already) {
      next = appendAssistantMessage(next, ask);
      if (next.phone && next.recruiterId) {
        try {
          await sendWhatsApp(next.phone, ask, next.recruiterId);
        } catch {
          next = {
            ...next,
            waOutbox: [...(next.waOutbox ?? []), ask],
          };
        }
      }
    }
  }
  await save(next);
  return { ok: true, candidate: next };
}

/** Persist the recruiter-picked call/interview instant without sending a WhatsApp invite. */
export async function setCandidateInterviewSlot(
  id: string,
  slot: string,
): Promise<UpdateFichaResult> {
  const candidate = await getCandidate(id);
  if (!candidate) return { ok: false, error: "missing" };
  const trimmed = slot.trim();
  if (!trimmed) return { ok: false, error: "missing" };
  const next: Candidate = {
    ...candidate,
    interviewSlot: trimmed,
    updatedAt: new Date().toISOString(),
  };
  await save(next);
  return { ok: true, candidate: next };
}

/** Attach or replace a recruiter-uploaded CV URL on the candidate. */
export async function updateCandidateCv(
  id: string,
  cvUrl: string,
): Promise<UpdateFichaResult> {
  const candidate = await getCandidate(id);
  if (!candidate) return { ok: false, error: "missing" };
  const trimmed = cvUrl.trim();
  if (!trimmed) return { ok: false, error: "missing" };
  const next: Candidate = {
    ...candidate,
    cvUrl: trimmed,
    updatedAt: new Date().toISOString(),
  };
  await save(next);
  return { ok: true, candidate: next };
}

export async function sweep(now = new Date()): Promise<number> {
  const candidates = await readAll();
  let moved = 0;
  for (let i = 0; i < candidates.length; i += 1) {
    let candidate = candidates[i];

    const autoPlan = planAutoSilence(candidate, now);
    if (autoPlan.kind === "nudge") {
      const turn = await throughAgent(candidate, "", {
        channel: candidate.channel === "whatsapp" ? "whatsapp" : "web",
        eventKind: "silence_nudge",
        eventPayload: String(autoPlan.attempt),
      });
      const nudge = (turn.reply ?? "").trim() || silenceNudgeText(autoPlan.attempt);
      candidate = appendAssistantMessage(candidate, nudge, now);
      candidate = {
        ...candidate,
        autoRetryCount: autoPlan.attempt,
        autoLastNudgeAt: now.toISOString(),
        autoMode: autoPlan.turnOff ? false : candidate.autoMode,
        updatedAt: now.toISOString(),
      };
      candidates[i] = candidate;
      moved += 1;
      continue;
    }

    if (!silenceDue(candidate, now)) continue;
    if (!candidate.nudgeSent) {
      candidate.nudgeSent = true;
      candidate.updatedAt = now.toISOString();
      candidates[i] = candidate;
      moved += 1;
      continue;
    }
    candidate.status = "on_hold";
    candidate.updatedAt = now.toISOString();
    candidates[i] = candidate;
    moved += 1;
  }
  if (moved) await writeAll(candidates);
  return moved;
}

/** Test helper: apply auto silence for one candidate with injected clock. */
export function applyAutoSilenceForTest(candidate: Candidate, now: Date): Candidate {
  const plan = planAutoSilence(candidate, now);
  if (plan.kind !== "nudge") return candidate;
  let next = appendAssistantMessage(candidate, silenceNudgeText(plan.attempt), now);
  next = {
    ...next,
    autoRetryCount: plan.attempt,
    autoLastNudgeAt: now.toISOString(),
    autoMode: plan.turnOff ? false : next.autoMode,
    updatedAt: now.toISOString(),
  };
  return next;
}
