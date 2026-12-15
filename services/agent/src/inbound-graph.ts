import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import {
  composeFullName,
  extractPatch,
  fieldLabelEs,
  isAffirmation,
  isDenial,
  isFieldRefusal,
  isSuspiciousEmail,
  missingRequired,
  needsReGreet,
  normalizeRequiredFields,
  requiredFieldsDelta,
  splitFullName,
  withReGreetPrefix,
  type Cadence,
  type Profile,
  type ScreeningFieldId,
  type StoredMessage,
} from "@sazon/screening";
import { repairForScan, scanAiVoice } from "./ai-scan.ts";
import { SAFE_REFUSE_ES, outputGuard, promptGuard } from "./guards.ts";
import { HUMANIZE_SYSTEM, humanizeRules } from "./humanize-voice.ts";
import {
  createFastLlm,
  createSmartLlm,
  llmConfigured,
  smartModelId,
} from "./llm.ts";
import { appendNode, finishRun, startRun } from "./runs.ts";

export type ConfirmStage =
  | "none"
  | "extract"
  | "ask"
  | "req_delta"
  | "status_ok"
  | "smalltalk"
  | "refuse";

export type ReqDeltaKind = "new_required" | "missing_no_delta" | "complete";

const InboundAnnotation = Annotation.Root({
  input: Annotation<string>,
  channel: Annotation<string | undefined>,
  candidateId: Annotation<string | undefined>,
  runId: Annotation<string>,
  profile: Annotation<Profile>,
  messages: Annotation<StoredMessage[]>,
  requiredFields: Annotation<ScreeningFieldId[]>,
  seenRequiredFields: Annotation<string[]>,
  cvUrl: Annotation<string | undefined>,
  cadenceSalt: Annotation<number>,
  profileLoaded: Annotation<boolean | undefined>,
  threadLoaded: Annotation<boolean | undefined>,
  jobReqsLoaded: Annotation<boolean | undefined>,
  extractedPatch: Annotation<Record<string, unknown> | undefined>,
  extractedFields: Annotation<string[]>,
  confirmNote: Annotation<string | undefined>,
  missing: Annotation<ScreeningFieldId | null>,
  reqDelta: Annotation<ScreeningFieldId[]>,
  routeKind: Annotation<ReqDeltaKind | undefined>,
  intentKind: Annotation<"status" | "other" | undefined>,
  confirmStage: Annotation<ConfirmStage>,
  draft: Annotation<string | undefined>,
  reply: Annotation<string | undefined>,
  humanizeRetries: Annotation<number>,
  aiScore: Annotation<number | undefined>,
  guardBlocked: Annotation<boolean | undefined>,
  reGreet: Annotation<boolean | undefined>,
  cadence: Annotation<Cadence | undefined>,
  seenRequiredFieldsNext: Annotation<string[] | undefined>,
  pendingSensitiveConfirm: Annotation<{ field: string; value: string } | null | undefined>,
  /** Pipeline status for coherent follow-ups. */
  status: Annotation<string | undefined>,
  /** Short candidate summary from the board. */
  summary: Annotation<string | undefined>,
  model: Annotation<string | undefined>,
  error: Annotation<string | undefined>,
});

type S = typeof InboundAnnotation.State;

function contentText(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part) {
          return String((part as { text?: string }).text ?? "");
        }
        return "";
      })
      .join("")
      .trim();
  }
  return String(content ?? "").trim();
}

function isStatusAsk(text: string): boolean {
  return /\b(estatus|status|proceso|avance|cómo\s+voy|como\s+voy|cómo\s+va|como\s+va|qué\s+falta|que\s+falta|novedad|solicitud)\b/i.test(
    text,
  );
}

/** Prior thread without the current inbound user tip. */
function priorMessages(messages: StoredMessage[] | undefined): StoredMessage[] {
  const list = messages ?? [];
  if (list.length >= 1 && list[list.length - 1]?.role === "user") return list.slice(0, -1);
  return list;
}

/** True if Nuria/RC already opened the thread (we contacted first or already greeted). */
export function threadAlreadyOpened(messages: StoredMessage[] | undefined): boolean {
  const prior = priorMessages(messages);
  return prior.some(
    (message) =>
      message.role === "assistant"
      && /hola|buenas|soy nuria|grupo saz[oó]n|vacante|te escribo|seguimiento/i.test(message.body),
  );
}

/** First non-empty prior message is from the assistant → we own the outreach agenda. */
export function assistantOwnsAgenda(messages: StoredMessage[] | undefined): boolean {
  const prior = priorMessages(messages);
  const first = prior.find((message) => message.body.trim().length > 0);
  return first?.role === "assistant";
}

function profileBrief(profile: Profile | undefined): string {
  if (!profile) return "(vacío)";
  const bits = [
    profile.fullName || composeFullName(profile.firstName, profile.lastName),
    profile.email,
    profile.city,
    profile.hasLicense === undefined ? undefined : profile.hasLicense ? "con licencia" : "sin licencia",
    profile.pronouns,
    profile.gender ? `género ${profile.gender}` : undefined,
    profile.salaryExpectation !== undefined
      ? `sueldo ${profile.salaryExpectation}${profile.salaryCurrency ? ` ${profile.salaryCurrency}` : ""}`
      : undefined,
  ].filter(Boolean);
  return bits.length ? bits.join(" · ") : "(sin datos aún)";
}

function recentThreadBrief(messages: StoredMessage[] | undefined, limit = 6): string {
  const prior = priorMessages(messages).slice(-limit);
  if (!prior.length) return "(sin mensajes previos)";
  return prior
    .map((message) => `${message.role === "assistant" ? "Nuria" : "CD"}: ${message.body.trim()}`)
    .join("\n");
}

function userTextAnswersField(text: string, field: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (field === "firstName" || field === "lastName" || field === "fullName") {
    const patch = extractPatch(t, new Date(), field);
    return patch.recognized.some((f) => f === field || f === "firstName" || f === "lastName" || f === "fullName");
  }
  return false;
}

function applyExtractedToProfile(
  profile: Profile,
  text: string,
  requiredFields: ScreeningFieldId[],
  pendingSensitive?: { field: string; value: string } | null,
): {
  profile: Profile;
  fields: string[];
  note?: string;
  refuseField?: string;
  pendingSensitiveConfirm?: { field: string; value: string } | null;
  confirmDraft?: string;
} {
  if (pendingSensitive?.field && pendingSensitive.value) {
    if (isAffirmation(text)) {
      const next: Profile = { ...profile, attempts: { ...profile.attempts } };
      if (pendingSensitive.field === "email") next.email = pendingSensitive.value;
      return {
        profile: next,
        fields: [pendingSensitive.field],
        note: "perfecto, me quedo con eso",
        pendingSensitiveConfirm: null,
      };
    }
    if (isDenial(text)) {
      return {
        profile,
        fields: [],
        pendingSensitiveConfirm: null,
        confirmDraft: `ok, ¿me pasas tu ${fieldLabelEs(pendingSensitive.field as ScreeningFieldId)} otra vez?`,
      };
    }
    return {
      profile,
      fields: [],
      pendingSensitiveConfirm: pendingSensitive,
      confirmDraft: `¿confirmas que tu ${fieldLabelEs(pendingSensitive.field as ScreeningFieldId)} es ${pendingSensitive.value}? (sí/no)`,
    };
  }

  const missing = missingRequired(profile, requiredFields);
  const awaiting = missing ?? "fullName";

  if (missing && isFieldRefusal(text)) {
    const attempts = { ...profile.attempts };
    attempts[missing] = (attempts[missing] ?? 0) + 1;
    return {
      profile: { ...profile, attempts },
      fields: [],
      refuseField: missing,
    };
  }

  const patch = extractPatch(text, new Date(), awaiting);
  const next: Profile = { ...profile, attempts: { ...profile.attempts } };
  const fields: string[] = [];
  if (patch.firstName && !next.firstName) {
    next.firstName = patch.firstName;
    fields.push("firstName");
  }
  if (patch.lastName && !next.lastName) {
    next.lastName = patch.lastName;
    fields.push("lastName");
  }
  if (patch.fullName) {
    next.fullName = patch.fullName;
    const split = splitFullName(patch.fullName);
    if (split.firstName && !next.firstName) next.firstName = split.firstName;
    if (split.lastName && !next.lastName) next.lastName = split.lastName;
    if (!fields.includes("fullName")) fields.push("fullName");
  }
  const composed = composeFullName(next.firstName, next.lastName);
  if (composed) next.fullName = composed;
  if (patch.hasLicense !== undefined) {
    next.hasLicense = patch.hasLicense;
    fields.push("hasLicense");
  }
  if (patch.city) {
    next.city = patch.city;
    fields.push("city");
  }
  if (patch.availability) {
    next.availability = patch.availability;
    fields.push("availability");
  }
  if (patch.schedule) {
    next.schedule = patch.schedule;
    fields.push("schedule");
  }
  if (patch.experienceYears !== undefined) {
    next.experienceYears = patch.experienceYears;
    fields.push("experience");
  }
  if (patch.startDate) {
    next.startDate = patch.startDate;
    fields.push("startDate");
  }
  if (patch.email) {
    if (isSuspiciousEmail(patch.email)) {
      return {
        profile,
        fields: [],
        pendingSensitiveConfirm: { field: "email", value: patch.email },
        confirmDraft: `¿confirmas que tu correo es ${patch.email}? (sí/no)`,
      };
    }
    next.email = patch.email;
    fields.push("email");
  }
  const uniq = [...new Set([...fields, ...patch.recognized].filter(Boolean))];
  const note =
    uniq.length > 0
      ? `perfecto, me quedo con eso`
      : undefined;
  return { profile: next, fields: uniq, note, pendingSensitiveConfirm: null };
}

export function planInboundCadence(text: string, salt: number): Cadence {
  const len = Math.max(1, text.trim().length);
  const thinkBase = 2_000 + ((salt * 1103) % 28_000);
  const thinkMs = Math.min(30_000, Math.max(2_000, thinkBase));
  const typeMs = Math.min(12_000, Math.max(1_200, Math.round(len * (40 + (salt % 30)))));
  return {
    thinkMs,
    typeMs,
    typo: false,
    revoke: false,
    text,
  };
}

async function ingestNode(state: S) {
  appendNode(state.runId, "ingest", `chars=${state.input.length}`);
  return { input: state.input.trim(), confirmStage: "none" as ConfirmStage, humanizeRetries: 0 };
}

async function promptGuardNode(state: S) {
  const result = promptGuard(state.input);
  appendNode(state.runId, "prompt_guard", result.ok ? "ok" : result.reason);
  if (!result.ok) {
    return {
      guardBlocked: true,
      confirmStage: "refuse" as ConfirmStage,
      draft: SAFE_REFUSE_ES,
      reply: SAFE_REFUSE_ES,
    };
  }
  return { guardBlocked: false };
}

async function loadProfileNode(state: S) {
  appendNode(state.runId, "load_profile", state.candidateId ?? "anon");
  return { profileLoaded: true, profile: state.profile ?? { attempts: {} } };
}

async function loadThreadNode(state: S) {
  appendNode(state.runId, "load_thread", `msgs=${(state.messages ?? []).length}`);
  return { threadLoaded: true, messages: state.messages ?? [] };
}

async function loadJobReqsNode(state: S) {
  const requiredFields = normalizeRequiredFields(state.requiredFields);
  appendNode(state.runId, "load_job_reqs", requiredFields.join(","));
  return { jobReqsLoaded: true, requiredFields };
}

async function mergeContextNode(state: S) {
  const messages = state.messages ?? [];
  const reGreet = needsReGreet(messages);
  appendNode(state.runId, "merge_context", reGreet ? "re_greet" : "ok");
  return {
    profile: state.profile ?? { attempts: {} },
    messages,
    requiredFields: normalizeRequiredFields(state.requiredFields),
    seenRequiredFields: state.seenRequiredFields ?? [],
    reGreet,
  };
}

async function extractPatchFastNode(state: S) {
  appendNode(state.runId, "extract_patch_fast", "rules");
  const applied = applyExtractedToProfile(
    state.profile ?? { attempts: {} },
    state.input,
    normalizeRequiredFields(state.requiredFields ?? []),
    state.pendingSensitiveConfirm,
  );
  const out: Partial<S> = {
    profile: applied.profile,
    extractedFields: applied.fields,
    confirmNote: applied.note,
    extractedPatch: { fields: applied.fields },
    pendingSensitiveConfirm: applied.pendingSensitiveConfirm,
  };
  if (applied.confirmDraft) {
    out.draft = applied.confirmDraft;
    out.confirmStage = "ask";
  }
  if (applied.refuseField) {
    const tries = applied.profile.attempts[applied.refuseField] ?? 1;
    const label = fieldLabelEs(applied.refuseField as ScreeningFieldId);
    out.draft =
      tries >= 2
        ? `entiendo que prefieres no pasar tu ${label}; lo dejo pendiente y seguimos con lo demás si se puede`
        : `lo necesito para avanzar con la vacante — ¿me pasas tu ${label}?`;
    out.confirmStage = "ask";
    out.confirmNote = undefined;
  }
  return out;
}

async function applyPatchNode(state: S) {
  appendNode(state.runId, "apply_patch", `${(state.extractedFields ?? []).length} fields`);
  return {};
}

async function confirmExtractNode(state: S) {
  const fields = state.extractedFields ?? [];
  appendNode(state.runId, "confirm_extract", fields.join(",") || "none");
  if (fields.length) {
    return { confirmStage: "extract" as ConfirmStage, confirmNote: state.confirmNote ?? "perfecto, me quedo con eso" };
  }
  // Keep refuse / sensitive-confirm presets (do not wipe confirmStage:"ask").
  if (state.confirmStage === "ask" && state.draft) {
    return { confirmStage: "ask" as ConfirmStage };
  }
  return { confirmStage: "none" as ConfirmStage };
}

async function gapFastNode(state: S) {
  const missing = missingRequired(
    state.profile ?? { attempts: {} },
    state.requiredFields ?? [],
    state.cvUrl,
  );
  appendNode(state.runId, "gap_fast", missing ?? "complete");
  return { missing };
}

async function reqDeltaCheckNode(state: S) {
  const delta = requiredFieldsDelta(state.requiredFields ?? [], state.seenRequiredFields);
  const missing = state.missing;
  let routeKind: ReqDeltaKind = "complete";
  if (delta.length > 0 && missing && delta.includes(missing)) {
    routeKind = "new_required";
  } else if (missing) {
    routeKind = "missing_no_delta";
  } else {
    routeKind = "complete";
  }
  appendNode(state.runId, "req_delta_check", `${routeKind}:${delta.join(",") || "-"}`);
  return { reqDelta: delta, routeKind };
}

async function draftReqDeltaNode(state: S) {
  const field = state.reqDelta[0] ?? state.missing;
  const label = field ? fieldLabelEs(field) : "documento";
  const draft = withReGreetPrefix(
    `acabo de darme cuenta que la posición también pide tu ${label}, ¿me lo puedes compartir?`,
    Boolean(state.reGreet),
  );
  appendNode(state.runId, "draft_req_delta", field ?? "");
  return { draft, confirmStage: "req_delta" as ConfirmStage };
}

async function confirmReqDeltaNode(state: S) {
  appendNode(state.runId, "confirm_req_delta", "ok");
  return { draft: state.draft };
}

async function draftAskNode(state: S) {
  if (state.draft && (state.confirmStage === "ask" || state.pendingSensitiveConfirm)) {
    appendNode(state.runId, "draft_ask", "preset");
    return { draft: state.draft, confirmStage: "ask" as ConfirmStage };
  }
  const field = state.missing;
  let label = field ? fieldLabelEs(field) : "dato";
  const profile = state.profile ?? { attempts: {} };
  if (field && userTextAnswersField(state.input, field)) {
    const fallback = field === "firstName" && profile.firstName ? "apellido" : field === "lastName" ? "apellido" : label;
    label = fallback;
  }
  const prefix = state.confirmNote ? `${state.confirmNote}. ` : "";
  const status = isStatusAsk(state.input);
  const salary = /\b(salario|sueldo|pagan|pago)\b/i.test(state.input);
  const greet = /^(hola|buenas|hey|qué\s+tal|que\s+tal)\b/i.test(state.input.trim());
  let question =
    field && profile.firstName && !profile.lastName && field === "lastName"
      ? `${prefix}¿me pasas tu apellido?`
      : `${prefix}¿me pasas tu ${label}?`;
  if (status && field) {
    question = `${prefix}el proceso sigue abierto. para avanzar, ¿me pasas tu ${label}?`;
  } else if (salary && field) {
    question = `${prefix}el sueldo lo vemos en entrevista. para seguir, ¿me pasas tu ${label}?`;
  } else if (greet && field) {
    const opened = threadAlreadyOpened(state.messages);
    if (opened) {
      question = prefix
        ? `${prefix}para seguir, ¿me pasas tu ${label}?`
        : `hola, para seguir, ¿me pasas tu ${label}?`;
    } else {
      question = `hola, soy Nuria de Grupo Sazón. te escribo por la vacante — ¿me pasas tu ${label}?`;
    }
  }
  const draft = withReGreetPrefix(
    question,
    Boolean(state.reGreet) && !threadAlreadyOpened(state.messages),
  );
  appendNode(state.runId, "draft_ask", field ?? "");
  return { draft, confirmStage: "ask" as ConfirmStage };
}

async function confirmAskNode(state: S) {
  appendNode(state.runId, "confirm_ask", "ok");
  return { draft: state.draft };
}

async function intentRouteNode(state: S) {
  const intentKind = isStatusAsk(state.input) ? "status" : "other";
  appendNode(state.runId, "intent_route", intentKind);
  return { intentKind };
}

async function draftStatusOkNode(state: S) {
  const draft = withReGreetPrefix(
    "vas bien, ya tengo lo esencial; te aviso cuando haya novedad",
    Boolean(state.reGreet),
  );
  appendNode(state.runId, "draft_status_ok", "ok");
  return { draft, confirmStage: "status_ok" as ConfirmStage };
}

async function confirmStatusOkNode(state: S) {
  appendNode(state.runId, "confirm_status_ok", "ok");
  return { draft: state.draft };
}

async function draftSmalltalkNode(state: S) {
  const greet = /^(hola|buenas|hey|qué\s+tal|que\s+tal)\b/i.test(state.input.trim());
  const missing = state.missing;
  const longGap = Boolean(state.reGreet);
  const opened = threadAlreadyOpened(state.messages);
  const weLead = assistantOwnsAgenda(state.messages) || opened;
  const note = state.confirmNote?.trim();
  const name = state.profile?.firstName?.trim();
  const label = missing ? fieldLabelEs(missing) : "";
  let draft: string;

  if (missing) {
    // Always keep the screening agenda — never flip initiative to the candidate.
    if (longGap && !opened) {
      draft = `hola de nuevo, soy Nuria de Grupo Sazón. para seguir, ¿me pasas tu ${label}?`;
    } else if (greet && !opened) {
      draft = `hola, soy Nuria de Grupo Sazón. te escribo por la vacante — ¿me pasas tu ${label}?`;
    } else if (greet && opened) {
      draft = note
        ? `${note}. para seguir, ¿me pasas tu ${label}?`
        : `hola, seguimos con la vacante — ¿me pasas tu ${label}?`;
    } else {
      draft = withReGreetPrefix(
        note ? `${note}. ¿me pasas tu ${label}?` : `¿me pasas tu ${label}?`,
        longGap && !opened,
      );
    }
  } else if (greet && weLead) {
    // CD said hi after we already contacted — acknowledge and stay on the process.
    draft = name
      ? `hola ${name}, seguimos con tu postulación; te escribo si hace falta algún dato`
      : "hola, te contacto por la vacante — ¿me confirmas tu nombre completo para seguir?";
  } else if (greet || longGap) {
    // Cold inbound from the candidate (no prior outreach from us).
    draft = longGap
      ? "hola de nuevo, soy Nuria de Grupo Sazón — te escribo por la vacante. ¿me pasas tu nombre?"
      : "hola, soy Nuria de Grupo Sazón — te escribo por la vacante. ¿me pasas tu nombre?";
  } else {
    const thanks = note || (name ? `gracias ${name}, ya tengo lo principal` : "recibido");
    draft = withReGreetPrefix(
      `${thanks}; te escribo si hace falta otro dato de la vacante`,
      longGap && !opened,
    );
  }
  appendNode(
    state.runId,
    "draft_smalltalk",
    `${longGap ? "re_greet" : greet ? "greet" : "other"}:${opened ? "opened" : "fresh"}`,
  );
  return { draft, confirmStage: "smalltalk" as ConfirmStage };
}

async function humanizeSmartNode(state: S) {
  appendNode(state.runId, "humanize_smart", smartModelId());
  const fromScanRetry = typeof state.aiScore === "number" && state.aiScore >= 35;
  const humanizeRetries = fromScanRetry
    ? (state.humanizeRetries ?? 0) + 1
    : (state.humanizeRetries ?? 0);
  const seed = fromScanRetry
    ? repairForScan(state.draft || state.reply || "")
    : (state.draft || state.reply || "");
  const base = humanizeRules(seed);
  if (!llmConfigured()) {
    return { reply: base, draft: base, model: smartModelId(), humanizeRetries, aiScore: undefined };
  }
  try {
    const llm = createSmartLlm();
    const opened = threadAlreadyOpened(state.messages);
    const weLead = assistantOwnsAgenda(state.messages) || opened;
    const missingLabel = state.missing ? fieldLabelEs(state.missing) : "ninguno";
    const contextBlock = [
      `Estado pipeline: ${state.status ?? "desconocido"}`,
      `Resumen ficha: ${state.summary?.trim() || profileBrief(state.profile)}`,
      `Perfil: ${profileBrief(state.profile)}`,
      `Dato pendiente: ${missingLabel}`,
      `Nuria ya abrió el hilo: ${opened ? "sí" : "no"}`,
      `Nuria lleva la agenda (contactó primero): ${weLead ? "sí" : "no"}`,
      "Hilo reciente:",
      recentThreadBrief(state.messages),
      "",
      "Reglas de esta respuesta:",
      "- No te presentes de nuevo si Nuria ya saludó en el hilo.",
      "- No preguntes «¿en qué te ayudo?»; tú contactaste por la vacante y llevas la agenda.",
      "- Si falta un dato, pídelo; si no, cierra con el siguiente paso del proceso.",
      "",
      `Borrador a reescribir para WhatsApp (conserva la intención):\n${base}`,
    ].join("\n");
    const result = await llm.invoke([
      new SystemMessage(HUMANIZE_SYSTEM),
      new HumanMessage(contextBlock),
    ]);
    const reply = humanizeRules(contentText(result.content) || base);
    return { reply, draft: reply, model: smartModelId(), humanizeRetries, aiScore: undefined };
  } catch (error) {
    return {
      reply: base,
      draft: base,
      error: error instanceof Error ? error.message : "humanize_failed",
      model: smartModelId(),
      humanizeRetries,
      aiScore: undefined,
    };
  }
}

async function aiScanNode(state: S) {
  const text = state.reply || state.draft || "";
  const scan = scanAiVoice(text);
  appendNode(state.runId, "ai_scan", `${scan.pass ? "pass" : "fail"}:${scan.score}`);
  return { aiScore: scan.score, reply: text };
}

async function outputGuardNode(state: S) {
  const text = state.reply || state.draft || "";
  const result = outputGuard(text);
  appendNode(state.runId, "output_guard", result.ok ? "ok" : result.reason);
  if (!result.ok) {
    return {
      guardBlocked: true,
      confirmStage: "refuse" as ConfirmStage,
      reply: SAFE_REFUSE_ES,
      draft: SAFE_REFUSE_ES,
    };
  }
  return { reply: text };
}

async function safeRefuseNode(state: S) {
  appendNode(state.runId, "safe_refuse", "ok");
  return { reply: SAFE_REFUSE_ES, draft: SAFE_REFUSE_ES, confirmStage: "refuse" as ConfirmStage };
}

async function cadencePlanNode(state: S) {
  const text = state.reply || SAFE_REFUSE_ES;
  const cadence = planInboundCadence(text, state.cadenceSalt ?? 7);
  appendNode(state.runId, "cadence_plan", `think=${cadence.thinkMs},type=${cadence.typeMs}`);
  return { cadence, reply: text };
}

async function waPresenceSendNode(state: S) {
  appendNode(
    state.runId,
    "wa_presence_send",
    state.channel === "whatsapp" ? "pending_client" : "skip",
  );
  return {};
}

async function persistSeenReqsNode(state: S) {
  const next = normalizeRequiredFields(state.requiredFields);
  appendNode(state.runId, "persist_seen_reqs", next.join(","));
  return { seenRequiredFieldsNext: next };
}

async function finalizeNode(state: S) {
  appendNode(state.runId, "finalize", state.error ? `error:${state.error}` : state.confirmStage);
  finishRun(state.runId, {
    route: state.confirmStage === "refuse" ? "fast" : "smart",
    model: state.model,
    output: state.reply,
    error: state.error,
  });
  return {};
}

function afterPromptGuard(state: S) {
  return state.guardBlocked ? "safe_refuse" : "load_profile";
}

function afterReqDelta(state: S) {
  // Refuse reask / typo confirm drafts already set — do not replace with smalltalk.
  if (state.confirmStage === "ask" && state.draft) return "draft_ask";
  if (state.routeKind === "new_required") return "draft_req_delta";
  if (state.routeKind === "missing_no_delta") return "draft_ask";
  return "intent_route";
}

function afterIntent(state: S) {
  return state.intentKind === "status" ? "draft_status_ok" : "draft_smalltalk";
}

function afterAiScan(state: S) {
  const fail = (state.aiScore ?? 0) >= 35;
  if (fail && (state.humanizeRetries ?? 0) < 2) {
    return "humanize_smart";
  }
  return "output_guard";
}

const graph = new StateGraph(InboundAnnotation)
  .addNode("ingest", ingestNode)
  .addNode("prompt_guard", promptGuardNode)
  .addNode("load_profile", loadProfileNode)
  .addNode("load_thread", loadThreadNode)
  .addNode("load_job_reqs", loadJobReqsNode)
  .addNode("merge_context", mergeContextNode)
  .addNode("extract_patch_fast", extractPatchFastNode)
  .addNode("apply_patch", applyPatchNode)
  .addNode("confirm_extract", confirmExtractNode)
  .addNode("gap_fast", gapFastNode)
  .addNode("req_delta_check", reqDeltaCheckNode)
  .addNode("draft_req_delta", draftReqDeltaNode)
  .addNode("confirm_req_delta", confirmReqDeltaNode)
  .addNode("draft_ask", draftAskNode)
  .addNode("confirm_ask", confirmAskNode)
  .addNode("intent_route", intentRouteNode)
  .addNode("draft_status_ok", draftStatusOkNode)
  .addNode("confirm_status_ok", confirmStatusOkNode)
  .addNode("draft_smalltalk", draftSmalltalkNode)
  .addNode("humanize_smart", humanizeSmartNode)
  .addNode("ai_scan", aiScanNode)
  .addNode("output_guard", outputGuardNode)
  .addNode("safe_refuse", safeRefuseNode)
  .addNode("cadence_plan", cadencePlanNode)
  .addNode("wa_presence_send", waPresenceSendNode)
  .addNode("persist_seen_reqs", persistSeenReqsNode)
  .addNode("finalize", finalizeNode)
  .addEdge(START, "ingest")
  .addEdge("ingest", "prompt_guard")
  .addConditionalEdges("prompt_guard", afterPromptGuard, {
    safe_refuse: "safe_refuse",
    load_profile: "load_profile",
  })
  .addEdge("load_profile", "load_thread")
  .addEdge("load_thread", "load_job_reqs")
  .addEdge("load_job_reqs", "merge_context")
  .addEdge("merge_context", "extract_patch_fast")
  .addEdge("extract_patch_fast", "apply_patch")
  .addEdge("apply_patch", "confirm_extract")
  .addEdge("confirm_extract", "gap_fast")
  .addEdge("gap_fast", "req_delta_check")
  .addConditionalEdges("req_delta_check", afterReqDelta, {
    draft_req_delta: "draft_req_delta",
    draft_ask: "draft_ask",
    intent_route: "intent_route",
  })
  .addEdge("draft_req_delta", "confirm_req_delta")
  .addEdge("confirm_req_delta", "humanize_smart")
  .addEdge("draft_ask", "confirm_ask")
  .addEdge("confirm_ask", "humanize_smart")
  .addConditionalEdges("intent_route", afterIntent, {
    draft_status_ok: "draft_status_ok",
    draft_smalltalk: "draft_smalltalk",
  })
  .addEdge("draft_status_ok", "confirm_status_ok")
  .addEdge("confirm_status_ok", "humanize_smart")
  .addEdge("draft_smalltalk", "humanize_smart")
  .addEdge("humanize_smart", "ai_scan")
  .addConditionalEdges("ai_scan", afterAiScan, {
    humanize_smart: "humanize_smart",
    output_guard: "output_guard",
  })
  .addEdge("output_guard", "cadence_plan")
  .addEdge("safe_refuse", "cadence_plan")
  .addEdge("cadence_plan", "wa_presence_send")
  .addEdge("wa_presence_send", "persist_seen_reqs")
  .addEdge("persist_seen_reqs", "finalize")
  .addEdge("finalize", END);

export const inboundMessageGraph = graph.compile({ name: "inbound-message" });

export async function runInboundMessage(input: {
  text: string;
  channel?: string;
  candidateId?: string;
  runId: string;
  profile?: Profile;
  messages?: StoredMessage[];
  requiredFields?: ScreeningFieldId[];
  seenRequiredFields?: string[];
  cvUrl?: string;
  cadenceSalt?: number;
  pendingSensitiveConfirm?: { field: string; value: string } | null;
  status?: string;
  summary?: string;
}) {
  startRun({
    id: input.runId,
    input: input.text,
    channel: input.channel,
    candidateId: input.candidateId,
  });
  return inboundMessageGraph.invoke({
    input: input.text,
    channel: input.channel,
    candidateId: input.candidateId,
    runId: input.runId,
    profile: input.profile ?? { attempts: {} },
    messages: input.messages ?? [],
    requiredFields: normalizeRequiredFields(input.requiredFields),
    seenRequiredFields: input.seenRequiredFields ?? [],
    cvUrl: input.cvUrl,
    cadenceSalt: input.cadenceSalt ?? 7,
    pendingSensitiveConfirm: input.pendingSensitiveConfirm ?? null,
    status: input.status,
    summary: input.summary,
    extractedFields: [],
    reqDelta: [],
    confirmStage: "none",
    humanizeRetries: 0,
  });
}

/** Keep chooseRoute for unit tests / compatibility. */
export type ComplexityRoute = "fast" | "smart";
const COMPLEX_HINT =
  /\b(negoci\w*|salari\w*|oferta|contrato|legal|explic\w*|por\s+qu[eé]|compar\w*|estrateg\w*|plan\w*|analy[sz]\w*|explain|why|complex|thinking)\b/i;

export function chooseRoute(text: string): ComplexityRoute {
  const trimmed = text.trim();
  if (trimmed.length > 280) return "smart";
  if (COMPLEX_HINT.test(trimmed)) return "smart";
  if ((trimmed.match(/[?.!]/g) || []).length >= 3) return "smart";
  return "fast";
}
