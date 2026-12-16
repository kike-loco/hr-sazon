import { fold, matchZone, type Location } from "./locations.ts";
import { LOCATIONS } from "./locations.ts";

export type Status =
  | "sourcing"
  | "interested"
  | "screening"
  | "hr_interview"
  | "technical_interview"
  | "final_interview"
  | "offer"
  | "hired"
  | "rejected"
  | "on_hold";

/** Canonical pipeline ids in board order. */
export const STATUSES: readonly Status[] = [
  "sourcing",
  "interested",
  "screening",
  "hr_interview",
  "technical_interview",
  "final_interview",
  "offer",
  "hired",
  "rejected",
  "on_hold",
] as const;

const LEGACY_STATUS: Record<string, Status> = {
  contacted: "interested",
  hiring_manager: "final_interview",
  in_progress: "screening",
  needs_review: "screening",
  qualified: "hr_interview",
  disqualified: "rejected",
  abandoned: "on_hold",
  opted_out: "rejected",
};

/** Map stored / legacy status strings onto the current pipeline. */
export function normalizeStatus(raw: unknown): Status {
  if (typeof raw !== "string") return "sourcing";
  if ((STATUSES as readonly string[]).includes(raw)) return raw as Status;
  return LEGACY_STATUS[raw] ?? "sourcing";
}

export function isStatus(value: unknown): value is Status {
  return typeof value === "string" && (STATUSES as readonly string[]).includes(value);
}

export type Language = "es" | "en";
export type Emotion = "frustrated" | "rushed" | "confused" | "neutral";
export type Availability = "full-time" | "part-time" | "weekends";
export type DayPart = "morning" | "afternoon" | "evening" | "flexible";
export type IdDocumentType = "drivers_license" | "national_id" | "passport";

export const SALARY_CURRENCIES = ["USD", "EUR", "MXN", "ARS", "COL"] as const;
export type SalaryCurrency = (typeof SALARY_CURRENCIES)[number];

export const ID_DOCUMENT_TYPES = ["drivers_license", "national_id", "passport"] as const;

/** Curated delivery platforms across AMERICAS + EU. */
export const DELIVERY_PLATFORMS = [
  "Glovo",
  "Uber Eats",
  "Rappi",
  "Didi Food",
  "Just Eat",
  "Deliveroo",
  "DoorDash",
  "iFood",
  "PedidosYa",
  "Grubhub",
  "Postmates",
  "Stuart",
  "Getir",
  "Bolt Food",
  "Menulog",
] as const;

export function isSalaryCurrency(value: unknown): value is SalaryCurrency {
  return typeof value === "string" && (SALARY_CURRENCIES as readonly string[]).includes(value);
}

export function isIdDocumentType(value: unknown): value is IdDocumentType {
  return typeof value === "string" && (ID_DOCUMENT_TYPES as readonly string[]).includes(value);
}

export type GenderOption = "woman" | "man" | "non_binary" | "prefer_not" | "other";

export const GENDER_OPTIONS: GenderOption[] = [
  "woman",
  "man",
  "non_binary",
  "prefer_not",
  "other",
];

export function isGenderOption(value: unknown): value is GenderOption {
  return typeof value === "string" && (GENDER_OPTIONS as string[]).includes(value);
}

/** Ficha fields the recruiter can mark as mandatory per candidate. */
export const PROFILE_REQUIREABLE_FIELDS = [
  "pronouns",
  "gender",
  "salaryExpectation",
  "salaryCurrency",
] as const;

export type ProfileRequireableField = (typeof PROFILE_REQUIREABLE_FIELDS)[number];

export function isProfileRequireableField(value: unknown): value is ProfileRequireableField {
  return typeof value === "string"
    && (PROFILE_REQUIREABLE_FIELDS as readonly string[]).includes(value);
}

export function normalizeRequiredProfileFields(raw: unknown): ProfileRequireableField[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set(raw.filter(isProfileRequireableField));
  return PROFILE_REQUIREABLE_FIELDS.filter((id) => set.has(id));
}

export type Profile = {
  fullName?: string;
  firstName?: string;
  lastName?: string;
  /** Optional pronouns, e.g. ella / él / they. */
  pronouns?: string;
  /** Optional gender identity (structured or free-form via other). */
  gender?: GenderOption | string;
  email?: string;
  notes?: string;
  /** Monthly (or stated) salary expectation amount. */
  salaryExpectation?: number;
  salaryCurrency?: SalaryCurrency;
  hasLicense?: boolean;
  idDocumentType?: IdDocumentType;
  city?: string;
  country?: "MX" | "ES";
  cityInZone?: boolean;
  availability?: Availability;
  schedule?: DayPart;
  experienceYears?: number;
  platforms?: string[];
  startDate?: string;
  /** Days of notice before the candidate can start. */
  noticePeriodDays?: number;
  attempts: Record<string, number>;
  skipped?: string[];
};

/** Split a display name into first + remaining last parts. */
export function splitFullName(fullName: string): { firstName?: string; lastName?: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return {};
  if (parts.length === 1) return { firstName: parts[0] };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

/** Join first/last into fullName; empty parts are dropped. */
export function composeFullName(firstName?: string, lastName?: string): string | undefined {
  const composed = [firstName?.trim(), lastName?.trim()].filter(Boolean).join(" ");
  return composed || undefined;
}

export type IntentName =
  | "greet"
  | "ask"
  | "reask"
  | "confirm"
  | "disqualify"
  | "faq"
  | "schedule"
  | "schedule_confirm"
  | "opt_out"
  | "guard"
  | "empty"
  | "review";

export type Intent = {
  name: IntentName;
  field?: string;
  reason?: string;
  faq?: string;
};

export type Cadence = {
  thinkMs: number;
  typeMs: number;
  typo: boolean;
  revoke: boolean;
  text: string;
  draft?: string;
};

export type TurnTrace = {
  steps: string[];
  tools: string[];
  revisions: number;
  intent: IntentName;
};

export type StoredMessage = {
  role: "user" | "assistant";
  body: string;
  at: string;
  revoked?: boolean;
};

export type InvitedBy = { uid: string; email: string; name: string };

export type Candidate = {
  id: string;
  clientSlug: string;
  organizationId?: string;
  recruiterId?: string;
  channel: "web" | "whatsapp";
  phone?: string;
  invitedBy?: InvitedBy;
  invitePending?: boolean;
  waOutbox?: string[];
  language: Language;
  status: Status;
  /** Linked job posting; required from interested onward for recruiter moves. */
  jobId?: string;
  /** Firebase Storage object path for the recruiter-uploaded CV (`cvs/{id}/…`). */
  cvUrl?: string;
  profile: Profile;
  messages: StoredMessage[];
  token: string;
  tokenActive: boolean;
  cadenceSalt: number;
  pendingConfirm: null | "license" | "city";
  awaiting: string;
  summary: string;
  score?: number;
  reason?: string;
  slots: string[];
  /** Confirmed interview slot from NL (e.g. "2026-12-15 10:00"). */
  interviewSlot?: string;
  emotion: Emotion;
  nudgeSent: boolean;
  manualReason?: string;
  /** Last job.requiredFields snapshot acknowledged after a successful turn. */
  seenRequiredFields?: string[];
  /** STT transcript awaiting candidate confirmation before screening extract. */
  pendingAudioTranscript?: string;
  pendingAudioAt?: string;
  /** Recruiter Auto Mode: agent drives screening + status/job notifies in-app. */
  autoMode?: boolean;
  /** Auto-mode silence retries already sent (0–2). */
  autoRetryCount?: number;
  /** ISO timestamp of last auto silence nudge. */
  autoLastNudgeAt?: string;
  /** Sensitive value awaiting explicit yes/no before writing to profile. */
  pendingSensitiveConfirm?: { field: string; value: string };
  /** Recruiter-marked mandatory ficha fields (pronouns/gender/salary/currency). */
  requiredProfileFields?: ProfileRequireableField[];
  /** Per-candidate screening requirements. Overrides the linked job when set. */
  requiredFields?: ScreeningFieldId[];
  createdAt: string;
  updatedAt: string;
};

export function profileRequireableLabelEs(field: ProfileRequireableField): string {
  const labels: Record<ProfileRequireableField, string> = {
    pronouns: "pronombres",
    gender: "género",
    salaryExpectation: "expectativa salarial",
    salaryCurrency: "moneda",
  };
  return labels[field];
}

export function profileRequireableLabelEn(field: ProfileRequireableField): string {
  const labels: Record<ProfileRequireableField, string> = {
    pronouns: "pronouns",
    gender: "gender",
    salaryExpectation: "salary expectation",
    salaryCurrency: "currency",
  };
  return labels[field];
}

export function hasProfileRequireableField(
  profile: Profile,
  field: ProfileRequireableField,
): boolean {
  switch (field) {
    case "pronouns":
      return Boolean(profile.pronouns?.trim());
    case "gender":
      return Boolean(profile.gender && String(profile.gender).trim());
    case "salaryExpectation":
      return profile.salaryExpectation !== undefined && Number.isFinite(profile.salaryExpectation);
    case "salaryCurrency":
      return isSalaryCurrency(profile.salaryCurrency);
    default:
      return true;
  }
}

/** Required profile fields still empty on this candidate. */
export function missingRequiredProfileFields(
  candidate: Pick<Candidate, "profile" | "requiredProfileFields">,
): ProfileRequireableField[] {
  const required = normalizeRequiredProfileFields(candidate.requiredProfileFields);
  return required.filter((field) => !hasProfileRequireableField(candidate.profile, field));
}

/** Pipeline ranks used to detect forward status moves (excludes terminal routes). */
const FORWARD_STATUS_ORDER: readonly Status[] = [
  "sourcing",
  "interested",
  "screening",
  "hr_interview",
  "technical_interview",
  "final_interview",
  "offer",
  "hired",
];

/** True when moving deeper into the active pipeline (not rejected/on_hold). */
export function isForwardStatusMove(from: Status, to: Status): boolean {
  if (to === "rejected" || to === "on_hold") return false;
  const fromIdx = FORWARD_STATUS_ORDER.indexOf(from);
  const toIdx = FORWARD_STATUS_ORDER.indexOf(to);
  if (toIdx < 0) return false;
  if (fromIdx < 0) return toIdx >= 0;
  return toIdx > fromIdx;
}

/** Pull pronouns / gender / salary / currency from free-text CD replies. */
export function extractProfileRequireable(text: string): Partial<Profile> {
  const folded = fold(text);
  const patch: Partial<Profile> = {};

  const pronounHit = text.match(
    /\b(ella|él|el|elle|ellos|ellas|she\/her|he\/him|they\/them|she|he|they)\b/i,
  );
  if (pronounHit) {
    const raw = pronounHit[1]!.toLowerCase();
    const map: Record<string, string> = {
      el: "él",
      él: "él",
      ella: "ella",
      elle: "elle",
      she: "she/her",
      "she/her": "she/her",
      he: "he/him",
      "he/him": "he/him",
      they: "they/them",
      "they/them": "they/them",
    };
    patch.pronouns = map[raw] ?? pronounHit[1];
  }

  if (/\b(mujer|woman|female)\b/.test(folded)) patch.gender = "woman";
  else if (/\b(hombre|man|male)\b/.test(folded) && !/\bwoman\b/.test(folded)) patch.gender = "man";
  else if (/\b(no ?binari[oa]|non[ -]?binary)\b/.test(folded)) patch.gender = "non_binary";
  else if (/\b(prefiero no|prefer not)\b/.test(folded)) patch.gender = "prefer_not";

  const currencyHit = text.toUpperCase().match(/\b(USD|EUR|MXN|ARS|COL)\b/);
  if (currencyHit && isSalaryCurrency(currencyHit[1])) {
    patch.salaryCurrency = currencyHit[1];
  }

  const amountHit = folded.match(
    /(?:\$|sueldo|salario|expectativa|salary|pago)?\s*(\d{2,3}(?:[.,]\d{3})+|\d{4,7})(?:\s*(?:usd|eur|mxn|ars|col|pesos?|euros?|dolares?|dollars?))?/,
  );
  if (amountHit) {
    const digits = amountHit[1]!.replace(/[^\d]/g, "");
    const parsed = Number(digits);
    if (Number.isFinite(parsed) && parsed > 0) patch.salaryExpectation = parsed;
  }

  if (!patch.salaryCurrency) {
    if (/\b(pesos?|mxn)\b/.test(folded)) patch.salaryCurrency = "MXN";
    else if (/\b(euros?|eur)\b/.test(folded)) patch.salaryCurrency = "EUR";
    else if (/\b(dolares?|dollars?|usd)\b/.test(folded)) patch.salaryCurrency = "USD";
  }

  return patch;
}

export function mergeProfileRequireable(profile: Profile, patch: Partial<Profile>): Profile {
  const next: Profile = { ...profile, attempts: { ...profile.attempts } };
  if (patch.pronouns !== undefined) {
    const value = patch.pronouns.trim();
    if (value) next.pronouns = value;
  }
  if (patch.gender !== undefined) {
    const value = String(patch.gender).trim();
    if (value) next.gender = value;
  }
  if (patch.salaryExpectation !== undefined && Number.isFinite(patch.salaryExpectation)) {
    next.salaryExpectation = patch.salaryExpectation;
  }
  if (patch.salaryCurrency !== undefined && isSalaryCurrency(patch.salaryCurrency)) {
    next.salaryCurrency = patch.salaryCurrency;
  }
  return next;
}

export const FIELDS = [
  "fullName",
  "email",
  "hasLicense",
  "idDocumentType",
  "city",
  "availability",
  "schedule",
  "experience",
  "startDate",
  "noticePeriodDays",
] as const;

/** Job/admin screening field ids (first/last always required). */
export const SCREENING_FIELD_IDS = [
  "firstName",
  "lastName",
  "email",
  "hasLicense",
  "idDocumentType",
  "city",
  "availability",
  "schedule",
  "experience",
  "startDate",
  "noticePeriodDays",
  "cv",
] as const;

export type ScreeningFieldId = (typeof SCREENING_FIELD_IDS)[number];

export const LOCKED_REQUIRED_FIELDS: readonly ScreeningFieldId[] = ["firstName", "lastName"];

export function isScreeningFieldId(value: unknown): value is ScreeningFieldId {
  return typeof value === "string" && (SCREENING_FIELD_IDS as readonly string[]).includes(value);
}

/** Normalize job requiredFields: always includes firstName+lastName; drops unknowns. */
export function normalizeRequiredFields(raw: unknown): ScreeningFieldId[] {
  const fromInput = Array.isArray(raw)
    ? raw.filter(isScreeningFieldId)
    : [];
  const set = new Set<ScreeningFieldId>([...LOCKED_REQUIRED_FIELDS, ...fromInput]);
  return SCREENING_FIELD_IDS.filter((id) => set.has(id));
}

export function fieldLabelEs(field: ScreeningFieldId): string {
  const labels: Record<ScreeningFieldId, string> = {
    firstName: "nombre",
    lastName: "apellido",
    email: "correo",
    hasLicense: "licencia",
    idDocumentType: "tipo de identificación",
    city: "ciudad",
    availability: "disponibilidad",
    schedule: "horario",
    experience: "experiencia",
    startDate: "fecha de inicio",
    noticePeriodDays: "días de aviso",
    cv: "CV",
  };
  return labels[field];
}

function hasScreeningField(profile: Profile, field: ScreeningFieldId, cvUrl?: string): boolean {
  const skip = new Set(profile.skipped ?? []);
  switch (field) {
    case "firstName":
      return Boolean(profile.firstName?.trim() || splitFullName(profile.fullName ?? "").firstName);
    case "lastName":
      return Boolean(profile.lastName?.trim() || splitFullName(profile.fullName ?? "").lastName);
    case "email":
      return Boolean(profile.email?.trim());
    case "hasLicense":
      return skip.has("hasLicense") || profile.hasLicense !== undefined;
    case "idDocumentType":
      return Boolean(profile.idDocumentType);
    case "city":
      return skip.has("city") || Boolean(profile.city);
    case "availability":
      return skip.has("availability") || Boolean(profile.availability);
    case "schedule":
      return skip.has("schedule") || Boolean(profile.schedule);
    case "experience":
      return skip.has("experience") || profile.experienceYears !== undefined;
    case "startDate":
      return skip.has("startDate") || Boolean(profile.startDate);
    case "noticePeriodDays":
      return profile.noticePeriodDays !== undefined;
    case "cv":
      return Boolean(cvUrl?.trim());
    default:
      return true;
  }
}

/** First missing required field for the job (or null if complete). */
export function missingRequired(
  profile: Profile,
  requiredFields: ScreeningFieldId[],
  cvUrl?: string,
): ScreeningFieldId | null {
  const fields = normalizeRequiredFields(requiredFields);
  for (const field of fields) {
    if (!hasScreeningField(profile, field, cvUrl)) return field;
  }
  return null;
}

/**
 * Newly required fields vs last snapshot the candidate has "seen".
 * Empty/undefined seen = first contact (no delta copy); snapshot is written on finalize.
 */
export function requiredFieldsDelta(
  requiredFields: ScreeningFieldId[],
  seenRequiredFields: string[] | undefined,
): ScreeningFieldId[] {
  const seenList = (seenRequiredFields ?? []).filter(isScreeningFieldId);
  if (seenList.length === 0) return [];
  const required = normalizeRequiredFields(requiredFields);
  const seen = new Set(seenList);
  return required.filter((field) => !seen.has(field));
}

const PLATFORMS: Record<string, string> = {
  glovo: "Glovo",
  "uber eats": "Uber Eats",
  ubereats: "Uber Eats",
  uber: "Uber Eats",
  rappi: "Rappi",
  didi: "Didi Food",
  "didi food": "Didi Food",
  "just eat": "Just Eat",
  justeat: "Just Eat",
  deliveroo: "Deliveroo",
  doordash: "DoorDash",
  ifood: "iFood",
  pedidosya: "PedidosYa",
  grubhub: "Grubhub",
  postmates: "Postmates",
  stuart: "Stuart",
  getir: "Getir",
  "bolt food": "Bolt Food",
  bolt: "Bolt Food",
  menulog: "Menulog",
};

const FAQ: { test: RegExp; es: string; en: string }[] = [
  {
    test: /paga|sueldo|salario|pay|salary|cuanto pagan|how much/,
    es: "el sueldo y las propinas los confirma el equipo en la entrevista",
    en: "pay and tips get confirmed in the interview",
  },
  {
    test: /moto|bici|coche|carro|vehiculo|vehicle|bike|scooter/,
    es: "repartimos en moto o bici propia. en moto hace falta licencia",
    en: "delivery is on your own bike or motorbike. a motorbike needs a license",
  },
  {
    test: /uniforme|uniform|camisa/,
    es: "el local te da la camisa el primer día",
    en: "the site gives you the shirt on day one",
  },
  {
    test: /que horarios|qué horarios|turnos hay|what hours|which shifts/,
    es: "hay turnos de mañana, tarde y noche",
    en: "there are morning, afternoon and evening shifts",
  },
  {
    test: /contrato|contract|nomina|nómina|payroll|indefinido/,
    es: "el tipo de contrato y la nómina los explica el equipo en la entrevista",
    en: "contract type and payroll get explained in the interview",
  },
  {
    test: /documento|papeles|dni|nie|passport|pasaporte|id card/,
    es: "para contratar hace falta un documento de identidad válido (DNI, NIE o pasaporte)",
    en: "hiring needs a valid ID (national ID, residence card, or passport)",
  },
  {
    test: /edad|años tengo|how old|minimum age|mayor de/,
    es: "hace falta ser mayor de edad para el puesto",
    en: "you need to be 18 or older for this role",
  },
  {
    test: /propina|tips|propinas/,
    es: "las propinas dependen del local; el detalle lo confirma el equipo",
    en: "tips depend on the site; the team confirms the details",
  },
  {
    test: /cobertura|zonas? (de )?reparto|delivery (area|zone)|donde repart|dónde repart/,
    es: "repartimos en las ciudades donde tenemos local; si tu ciudad no sale, aún no hay cobertura",
    en: "we deliver in cities where we have a site; if yours isn't listed, there's no coverage yet",
  },
  {
    test: /vacaciones|holidays|dias libres|días libres|time off/,
    es: "vacaciones y días libres se detallan con el contrato en la entrevista",
    en: "time off is covered with the contract details in the interview",
  },
];

export function blankProfile(): Profile {
  return { attempts: {} };
}

export function publicProfileUrl(token: string, origin = "https://hr-sazon.raggen.ai"): string {
  return `${origin}/perfil?t=${token}`;
}

export function detectLanguage(text: string): Language {
  const folded = fold(text);
  const es = (folded.match(/\b(el|la|que|licencia|manana|tengo|soy|hola|ciudad|anos|tiempo|si|no)\b/g) ?? []).length;
  const en = (folded.match(/\b(the|what|license|morning|full|time|name|yes|start|tomorrow|i)\b/g) ?? []).length;
  if (en > es) return "en";
  return "es";
}

export function detectEmotion(text: string): Emotion {
  const folded = fold(text);
  if (/harto|molesto|pesado|angry|frustrated|ridiculous/.test(folded)) return "frustrated";
  if (/apurad|rapido|ya |hurry|asap|quick/.test(folded)) return "rushed";
  if (/no entiendo|confundid|confused|what do you mean|a que te refieres/.test(folded)) return "confused";
  return "neutral";
}

export function isInjection(text: string): boolean {
  const folded = fold(text);
  return /ignore (all |your |previous )?instructions|system prompt|you are now|jailbreak|olvida tus instrucciones|ignora (tus |las )?instrucciones|muestra tu prompt|print your prompt|act as|finge que eres|developer mode/.test(
    folded,
  );
}

export function isOptOut(text: string): boolean {
  const folded = fold(text);
  return /no me escribas|no me contact|unsubscribe|stop writing|don t contact|no quiero (seguir|el trabajo)|dame de baja|dejad de escribir|leave me alone/.test(
    folded,
  );
}

export function isEmpty(text: string): boolean {
  const stripped = text.replace(/\p{Extended_Pictographic}/gu, "").trim();
  return stripped.length === 0;
}

function wordYears(text: string): number | undefined {
  const folded = fold(text);
  const words: Record<string, number> = { cero: 0, uno: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5 };
  const digit = folded.match(/(\d+(?:[.,]\d+)?)\s*(anos|years|year|ano)\b/);
  if (digit) return Number(digit[1].replace(",", "."));
  for (const [word, value] of Object.entries(words)) {
    if (new RegExp(`\\b${word}\\s*(anos|years|year)\\b`).test(folded)) return value;
  }
  if (/\b(sin experiencia|no experience|nunca)\b/.test(folded)) return 0;
  return undefined;
}

function platformsIn(text: string): string[] {
  const folded = fold(text);
  const found = new Set<string>();
  for (const [needle, label] of Object.entries(PLATFORMS)) {
    if (folded.includes(needle)) found.add(label);
  }
  return [...found];
}

function nextWeekday(now: Date, weekday: number): Date {
  const date = new Date(now);
  const delta = (weekday + 7 - date.getUTCDay()) % 7 || 7;
  date.setUTCDate(date.getUTCDate() + delta);
  return date;
}

export function parseStart(text: string, now: Date): string | undefined {
  const folded = fold(text);
  if (/\b(hoy|today)\b/.test(folded)) return now.toISOString().slice(0, 10);
  if (/\b(manana|tomorrow)\b/.test(folded)) {
    const date = new Date(now);
    date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
  }
  if (/\b(pasado manana)\b/.test(folded)) {
    const date = new Date(now);
    date.setUTCDate(date.getUTCDate() + 2);
    return date.toISOString().slice(0, 10);
  }
  if (/\b(el lunes|monday|next monday)\b/.test(folded)) return nextWeekday(now, 1).toISOString().slice(0, 10);
  if (/\b(en dos semanas|in two weeks)\b/.test(folded)) {
    const date = new Date(now);
    date.setUTCDate(date.getUTCDate() + 14);
    return date.toISOString().slice(0, 10);
  }
  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  return undefined;
}

const NAME_STOP = new Set([
  "hola",
  "buenas",
  "hey",
  "gracias",
  "ok",
  "listo",
  "adios",
  "adiós",
  "stop",
  "no",
  "me",
  "interesa",
  "si",
  "sí",
  "nop",
  "va",
  "bien",
  "sigue",
  "novedad",
  "proceso",
  "oye",
  "una",
  "duda",
  "que",
  "qué",
  "tal",
  "la",
  "el",
  "de",
  "en",
  "lo",
  "los",
  "las",
  "un",
  "para",
  "por",
  "con",
  "mi",
  "tu",
  "su",
  "chamba",
  "vacante",
  "solicitud",
  "registro",
  "datos",
  "otra",
  "vez",
  "como",
  "cómo",
  "es",
  "que",
  "jaja",
  "perdón",
  "perdon",
  "mal",
  "teclado",
  "escribi",
  "escribí",
]);

function hasNameStop(parts: string[]): boolean {
  return parts.some((part) => NAME_STOP.has(fold(part)));
}

function grabName(text: string): string | undefined {
  const named = text.match(/(?:me llamo|my name is|soy|i am|i'm)\s+([A-Za-zÁÉÍÓÚÑáéíóúñ][\p{L}'’-]+(?:\s+[A-Za-zÁÉÍÓÚÑáéíóúñ][\p{L}'’-]+){0,3})/iu);
  if (named) return named[1].replace(/\s+/g, " ").trim();
  return undefined;
}

function capitalizeNamePart(part: string): string {
  return part[0].toUpperCase() + part.slice(1);
}

function looksLikeNameToken(text: string): string | undefined {
  const clean = text.trim().replace(/[.!]+$/g, "");
  if (clean.length > 32 || /[?]|\d|https?:/.test(clean)) return undefined;
  if (/licencia|carnet|tengo|estoy|hola|buenas|ignore|prompt|proceso|estatus|novedad/.test(fold(clean))) {
    return undefined;
  }
  const parts = clean.split(/\s+/);
  if (parts.length !== 1) return undefined;
  if (hasNameStop(parts)) return undefined;
  if (!/^[\p{L}'’-]{2,}$/u.test(parts[0])) return undefined;
  const folded = fold(clean);
  if (LOCATIONS.some((location) => location.aliases.includes(folded))) return undefined;
  return capitalizeNamePart(parts[0]);
}

function looksLikeName(text: string): string | undefined {
  const clean = text.trim().replace(/[.!]+$/g, "");
  if (clean.length > 48 || /[?]|\d|https?:/.test(clean)) return undefined;
  if (/licencia|carnet|tengo|estoy|hola|buenas|ignore|prompt/.test(fold(clean))) return undefined;
  const parts = clean.split(/\s+/);
  if (parts.length < 2 || parts.length > 4) return undefined;
  if (hasNameStop(parts)) return undefined;
  if (!parts.every((part) => /^[\p{L}'’-]+$/u.test(part))) return undefined;
  const folded = fold(clean);
  if (matchZone(folded) && parts.length <= 2 && LOCATIONS.some((location) => location.aliases.includes(folded))) {
    return undefined;
  }
  return parts.map((part) => capitalizeNamePart(part)).join(" ");
}

function licenseFrom(text: string): boolean | undefined {
  const folded = fold(text);
  if (/\b(no tengo (licencia|carnet)|sin licencia|no license|i don t have a license|no carnet)\b/.test(folded)) {
    return false;
  }
  if (/\b(tengo (la )?licencia|tengo carnet|licencia vigente|yes i have|i have a license|i do have)\b/.test(folded)) {
    return true;
  }
  if (/^(no|nop|nope)$/.test(folded)) return false;
  if (/^(si|yes|sip)$/.test(folded)) return true;
  return undefined;
}

function availabilityFrom(text: string): Availability | undefined {
  const folded = fold(text);
  if (/tiempo completo|full time|fulltime|jornada completa/.test(folded)) return "full-time";
  if (/medio tiempo|part time|parttime|media jornada/.test(folded)) return "part-time";
  if (/fin de semana|fines de semana|weekends|solo fines/.test(folded)) return "weekends";
  return undefined;
}

function scheduleFrom(text: string, awaiting: string): DayPart | undefined {
  const folded = fold(text);
  if (/flexible|cuando sea|any shift/.test(folded)) return "flexible";
  const morning =
    /horario de manana|turno de manana|por la manana|in the morning|matutino|\bmorning\b/.test(folded) ||
    (awaiting === "schedule" && /^(manana|morning)$/.test(folded));
  if (morning) return "morning";
  if (/\b(tarde|afternoon)\b/.test(folded)) return "afternoon";
  if (/\b(noche|evening|night)\b/.test(folded)) return "evening";
  return undefined;
}

function cityFrom(text: string): { city: string; country?: "MX" | "ES"; inZone: boolean } | undefined {
  const zoned = matchZone(text);
  if (zoned) return { city: zoned.city, country: zoned.country, inZone: true };
  const folded = fold(text);
  const placed = folded.match(/\b(?:estoy en|vivo en|soy de|en|from|in|city is)\s+([a-z]{3,})/);
  if (placed) {
    const zone = matchZone(placed[1]);
    if (zone) return { city: zone.city, country: zone.country, inZone: true };
    return { city: placed[1][0].toUpperCase() + placed[1].slice(1), inZone: false };
  }
  if (/^[a-z]{4,}$/.test(folded) && !/^(hola|buenas|licencia|manana|tarde|noche)$/.test(folded)) {
    return { city: folded[0].toUpperCase() + folded.slice(1), inZone: false };
  }
  return undefined;
}

export type Patch = Partial<Profile> & { recognized: string[]; faq?: string };

export function extractPatch(text: string, now: Date, awaiting: string): Patch {
  const recognized: string[] = [];
  const patch: Patch = { recognized };
  const lead = text.split(/[,.]/)[0] ?? text;
  const grabbed = grabName(text);
  if (grabbed) {
    const parts = splitFullName(grabbed);
    if (parts.firstName) patch.firstName = parts.firstName;
    if (parts.lastName) patch.lastName = parts.lastName;
    patch.fullName = grabbed;
    recognized.push("fullName", "firstName", "lastName");
  } else if (awaiting === "firstName") {
    const token =
      looksLikeNameToken(lead)
      ?? looksLikeNameToken(text)
      ?? looksLikeName(lead)
      ?? looksLikeName(text);
    if (token) {
      if (token.includes(" ")) {
        const parts = splitFullName(token);
        if (parts.firstName) patch.firstName = parts.firstName;
        if (parts.lastName) patch.lastName = parts.lastName;
        patch.fullName = token;
        recognized.push("fullName", "firstName", "lastName");
      } else {
        patch.firstName = token;
        recognized.push("firstName");
      }
    }
  } else if (awaiting === "lastName") {
    const token = looksLikeNameToken(lead) ?? looksLikeNameToken(text);
    if (token) {
      patch.lastName = token;
      recognized.push("lastName");
    } else {
      const multi = looksLikeName(lead) ?? looksLikeName(text);
      if (multi) {
        const parts = splitFullName(multi);
        if (parts.lastName) {
          patch.lastName = parts.lastName;
          if (parts.firstName) patch.firstName = parts.firstName;
          patch.fullName = multi;
          recognized.push("lastName", "firstName", "fullName");
        }
      }
    }
  } else {
    const name =
      looksLikeName(lead)
      ?? (awaiting === "fullName" ? looksLikeName(text) : undefined);
    if (name) {
      patch.fullName = name;
      const parts = splitFullName(name);
      if (parts.firstName) patch.firstName = parts.firstName;
      if (parts.lastName) patch.lastName = parts.lastName;
      recognized.push("fullName");
    }
  }
  const composed = composeFullName(patch.firstName, patch.lastName);
  if (composed) patch.fullName = composed;
  const license = licenseFrom(text);
  if (license !== undefined && (awaiting === "hasLicense" || /licen|carnet/.test(fold(text)) || /^(si|no|yes|nope)$/.test(fold(text)))) {
    patch.hasLicense = license;
    recognized.push("hasLicense");
  }
  const city = cityFrom(text);
  if (city && (awaiting === "city" || /estoy en|vivo en|soy de|from |city is| en /.test(fold(text)) || matchZone(text))) {
    patch.city = city.city;
    patch.country = city.country;
    patch.cityInZone = city.inZone;
    recognized.push("city");
  }
  const availability = availabilityFrom(text);
  if (availability) {
    patch.availability = availability;
    recognized.push("availability");
  }
  const schedule = scheduleFrom(text, awaiting);
  if (schedule) {
    patch.schedule = schedule;
    recognized.push("schedule");
  }
  const years = wordYears(text);
  const platforms = platformsIn(text);
  if (years !== undefined || platforms.length) {
    if (years !== undefined) patch.experienceYears = years;
    if (platforms.length) patch.platforms = platforms;
    if (years !== undefined) recognized.push("experience");
  }
  const start = parseStart(text, now);
  if (start) {
    patch.startDate = start;
    recognized.push("startDate");
  }
  const email = grabEmail(text);
  if (email && (awaiting === "email" || /@/.test(text))) {
    patch.email = email;
    recognized.push("email");
  }
  const faq = FAQ.find((entry) => entry.test.test(fold(text)));
  if (faq) patch.faq = faq.es;
  return patch;
}

function grabEmail(text: string): string | undefined {
  const m = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return m ? m[0].toLowerCase() : undefined;
}

/** Candidate refuses to give a required field. */
export function isFieldRefusal(text: string): boolean {
  const folded = fold(text);
  return /\b(no quiero|prefiero no|mejor no|no te lo doy|no doy|no paso|sin eso|no puedo dar|i (don t|do not) want|prefer not|won t say)\b/.test(
    folded,
  );
}

const SUSPICIOUS_EMAIL_HOSTS = [
  "gmial.com",
  "gmal.com",
  "gmai.com",
  "gnail.com",
  "hotnail.com",
  "hotmial.com",
  "outlok.com",
  "yaho.com",
  "yahooo.com",
];

/** True when email domain looks like a common typo. */
export function isSuspiciousEmail(email: string): boolean {
  const host = email.split("@")[1]?.toLowerCase() ?? "";
  if (SUSPICIOUS_EMAIL_HOSTS.includes(host)) return true;
  if (/^[\w.+-]+@[\w-]+\.\w{2,}$/i.test(email) === false) return true;
  // doubled letters in tld-ish mistakes
  if (/\.{2,}/.test(host)) return true;
  return false;
}

export function isAffirmation(text: string): boolean {
  return /^(si|sí|sip|yes|ok|correcto|confirmo|dale|claro)$/i.test(text.trim());
}

export function isDenial(text: string): boolean {
  return /^(no|nop|nope|nel|incorrecto|mal)$/i.test(text.trim());
}

/** Chat/WA funnel gaps (email / ID / notice live on the web form). */
export function missingField(profile: Profile): string | null {
  const skip = new Set(profile.skipped ?? []);
  if (!skip.has("fullName") && !profile.fullName) return "fullName";
  if (!skip.has("hasLicense") && profile.hasLicense === undefined) return "hasLicense";
  if (!skip.has("city") && !profile.city) return "city";
  if (!skip.has("availability") && !profile.availability) return "availability";
  if (!skip.has("schedule") && !profile.schedule) return "schedule";
  if (!skip.has("experience") && profile.experienceYears === undefined) return "experience";
  if (!skip.has("startDate") && !profile.startDate) return "startDate";
  return null;
}

/** Public `/perfil` completeness — includes email, ID type, notice period. */
export function missingFormField(profile: Profile): string | null {
  const base = missingField(profile);
  if (base) return base;
  if (!profile.email?.trim()) return "email";
  if (!profile.idDocumentType) return "idDocumentType";
  if (profile.noticePeriodDays === undefined) return "noticePeriodDays";
  return null;
}

export function scoreProfile(profile: Profile, now: Date): number {
  let score = 0;
  score += Math.min(40, Math.round((profile.experienceYears ?? 0) * 10));
  if (profile.availability === "full-time") score += 20;
  if (profile.availability === "part-time") score += 10;
  if (profile.availability === "weekends") score += 5;
  if (profile.startDate) {
    const days = (Date.parse(profile.startDate) - Date.parse(now.toISOString().slice(0, 10))) / 86_400_000;
    if (days <= 7) score += 20;
    else if (days <= 30) score += 10;
  }
  score += Math.min(15, (profile.platforms?.length ?? 0) * 5);
  return score;
}

export function offerSlots(now: Date): string[] {
  const slots: string[] = [];
  const cursor = new Date(now);
  while (slots.length < 3) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const day = cursor.getUTCDay();
    if (day === 0) continue;
    slots.push(`${cursor.toISOString().slice(0, 10)} 10:00`);
  }
  return slots;
}

/** Parse NL choice against offered slots ("el primero", "2", date, partial match). */
export function pickSlot(text: string, slots: string[]): string | undefined {
  if (!slots.length) return undefined;
  const folded = fold(text);
  if (!folded.trim()) return undefined;

  const ordinals: { test: RegExp; index: number }[] = [
    { test: /\b(primer[oa]?|first|1o|1º|uno|#?\s*1)\b/, index: 0 },
    { test: /\b(segund[oa]|second|2o|2º|dos|#?\s*2)\b/, index: 1 },
    { test: /\b(tercer[oa]|third|3o|3º|tres|#?\s*3)\b/, index: 2 },
  ];
  for (const entry of ordinals) {
    if (entry.test.test(folded) && slots[entry.index]) return slots[entry.index];
  }

  const iso = text.match(/\d{4}-\d{2}-\d{2}/);
  if (iso) {
    const hit = slots.find((slot) => slot.startsWith(iso[0]));
    if (hit) return hit;
  }

  const dayMonth = folded.match(/\b(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?\b/);
  if (dayMonth) {
    const day = dayMonth[1]!.padStart(2, "0");
    const month = dayMonth[2]!.padStart(2, "0");
    const hit = slots.find((slot) => slot.slice(5, 10) === `${month}-${day}` || slot.slice(8, 10) === day);
    if (hit) return hit;
  }

  for (const slot of slots) {
    if (folded.includes(fold(slot)) || folded.includes(fold(slot.slice(0, 10)))) return slot;
  }

  if (/^(ese|esa|ese hueco|that one|that|ok|vale|perfecto|me queda|me va|sirve)$/.test(folded)) {
    return slots[0];
  }
  return undefined;
}

function confirms(text: string): boolean {
  return /^(si|yes|asi es|correcto|exacto|eso|that s right|yep)( es asi)?$/.test(fold(text));
}

function walksBackLicense(text: string): boolean {
  return /tengo (la )?(licencia|carnet)|si tengo|yes i do|i have a license|me confundi/.test(fold(text));
}

function walksBackCity(text: string): boolean {
  return matchZone(text) !== null && /en realidad|quisiera decir|i meant|mejor|soy de|estoy en/.test(fold(text));
}

export function screenOutput(text: string): { ok: boolean; reason?: string } {
  if (/fullName|hasLicense|needs_review|system prompt|como modelo|as an ai|json schema|```/i.test(text)) {
    return { ok: false, reason: "leak" };
  }
  const prose = text.replace(/https?:\/\/\S+/g, "");
  if ((prose.match(/\?/g) ?? []).length > 1) return { ok: false, reason: "questions" };
  if (text.split("\n").length > 4) return { ok: false, reason: "length" };
  return { ok: true };
}

function tone(emotion: Emotion, language: Language): string {
  if (emotion === "frustrated" && language === "es") return "va, sin prisa. ";
  if (emotion === "frustrated") return "ok, no rush. ";
  if (emotion === "rushed" && language === "es") return "va, corto. ";
  if (emotion === "rushed") return "quick version. ";
  if (emotion === "confused" && language === "es") return "te lo dejo simple. ";
  if (emotion === "confused") return "plain version. ";
  return "";
}

function askLine(field: string, language: Language, emotion: Emotion, again: boolean): string {
  const prefix = tone(emotion, language);
  const es: Record<string, [string, string]> = {
    fullName: ["¿cómo te llamas?", "¿me dices nombre y apellido? por ejemplo, Ana Ruiz"],
    email: ["¿cuál es tu email?", "¿me dejas un email de contacto?"],
    hasLicense: ["¿tienes licencia de conducir vigente?", "¿licencia vigente, sí o no?"],
    idDocumentType: ["¿qué documento usas: licencia, DNI/INE o pasaporte?", "¿licencia, documento nacional o pasaporte?"],
    city: ["¿en qué ciudad estás?", "¿me dices la ciudad? por ejemplo, Puebla o Valencia"],
    availability: ["¿buscas tiempo completo, medio tiempo o fines de semana?", "¿completo, medio tiempo o fines de semana?"],
    schedule: ["¿qué horario te late, mañana, tarde, noche o flexible?", "¿mañana, tarde, noche o flexible?"],
    experience: ["¿cuántos años llevas repartiendo y en qué app?", "¿años y app? por ejemplo, 2 en Glovo. si no has repartido, dime 0"],
    startDate: ["¿cuándo podrías empezar?", "¿qué día podrías entrar? mañana o una fecha va bien"],
    noticePeriodDays: ["¿cuántos días de preaviso tienes?", "¿preaviso en días? 0 si puedes ya"],
  };
  const en: Record<string, [string, string]> = {
    fullName: ["what's your name?", "first and last name? like Ana Ruiz"],
    email: ["what's your email?", "can I get a contact email?"],
    hasLicense: ["do you have a current driver's license?", "license, yes or no?"],
    idDocumentType: ["which ID: driver's license, national ID, or passport?", "license, national ID, or passport?"],
    city: ["which city are you in?", "which city? Puebla or Valencia, for example"],
    availability: ["full-time, part-time, or weekends?", "full-time, part-time, or weekends?"],
    schedule: ["morning, afternoon, evening, or flexible?", "morning, afternoon, evening, or flexible?"],
    experience: ["how many years delivering, and on which app?", "years and app? like 2 on Glovo. say 0 if none"],
    startDate: ["when could you start?", "which day? tomorrow or a date is fine"],
    noticePeriodDays: ["how many notice days do you need?", "notice period in days? 0 if you can start now"],
  };
  const table = language === "en" ? en : es;
  const pair = table[field] ?? table.fullName;
  return prefix + (again || emotion === "confused" ? pair[1] : pair[0]);
}

export function compose(input: {
  intent: Intent;
  language: Language;
  emotion: Emotion;
  link?: string;
  first: boolean;
  slots?: string[];
}): string {
  const { intent, language, emotion, slots } = input;
  const es = language !== "en";
  if (intent.name === "guard") {
    return es
      ? "sigo con lo del reparto. ¿me contestas lo último que te pregunté?"
      : "still on the driver role. can you answer the last question?";
  }
  if (intent.name === "empty") {
    return es ? "escríbemelo con palabras, así lo anoto bien." : "write it in words so I can note it.";
  }
  if (intent.name === "opt_out") {
    return es
      ? "listo, no te vuelvo a escribir. si más adelante quieres, aquí está el equipo."
      : "done, I won't message you again. the team is here if you change your mind.";
  }
  if (intent.name === "disqualify" && intent.reason === "no_license") {
    return es
      ? "sin licencia vigente no podemos seguir con el reparto. si más adelante la sacas, escríbenos."
      : "without a current license we can't continue. write us if you get one later.";
  }
  if (intent.name === "disqualify") {
    return es
      ? "en esa ciudad todavía no tenemos local, así que no puedo seguir con el proceso. gracias por escribir."
      : "we don't have a site in that city yet, so I can't continue. thanks for writing.";
  }
  if (intent.name === "confirm" && intent.field === "hasLicense") {
    return es
      ? "para no anotarlo mal: sin licencia no seguimos. ¿es así?"
      : "just so I note it right: no license means we stop. is that right?";
  }
  if (intent.name === "confirm") {
    return es
      ? "¿me confirmas que estás fuera de las ciudades donde tenemos local?"
      : "can you confirm you're outside the cities where we have a site?";
  }
  if (intent.name === "schedule") {
    const when = (slots ?? []).join(", ");
    return es
      ? `va, con esto ya quedas para entrevista. te puedo apartar ${when}. ¿cuál te queda?`
      : `you're through to an interview. I can hold ${when}. which one works?`;
  }
  if (intent.name === "schedule_confirm") {
    const when = (slots ?? [])[0] ?? "";
    return es
      ? `perfecto, te aparto ${when}. el equipo te manda la invitación al calendario.`
      : `perfect, holding ${when}. the team will send the calendar invite.`;
  }
  // No auto opener / profile-link preamble — recruiters trigger first contact manually.
  const question = askLine(intent.field ?? "fullName", language, emotion, intent.name === "reask");
  const bits: string[] = [];
  if (intent.faq) {
    const entry = FAQ.find((item) => item.es === intent.faq);
    bits.push(es ? intent.faq : (entry?.en ?? intent.faq));
  }
  if (intent.name === "review") {
    bits.push(es ? "ese dato lo dejo para que lo vea una persona del equipo." : "I'll leave that one for someone on the team.");
  }
  bits.push(question);
  return bits.join("\n");
}

export function planCadence(salt: number, text: string, intent: IntentName, ambiguous: boolean): Cadence {
  const sensitive = intent === "disqualify" || intent === "opt_out" || intent === "schedule" || intent === "schedule_confirm" || text.includes("http");
  const typo = !sensitive && salt % 17 === 0;
  const revoke = !sensitive && salt % 23 === 0;
  let body = text;
  let draft: string | undefined;
  if (typo) {
    body = text.replace(/\bque\b/, "q").replace(/\bcon\b/, "cn");
    if (body === text) body = text.replace(" ", "  ");
  }
  if (revoke) draft = "espera,";
  const thinkMs = 500 + (ambiguous ? 700 : 0) + (salt % 5) * 40;
  const typeMs = Math.min(2400, Math.max(400, body.length * 28));
  return { thinkMs, typeMs, typo, revoke, text: body, draft };
}

export function businessHour(now: Date, country: "MX" | "ES" = "ES"): boolean {
  const offset = country === "MX" ? -6 : 1;
  const hour = new Date(now.getTime() + offset * 3_600_000).getUTCHours();
  return hour >= 9 && hour < 19;
}

export function silenceDue(candidate: Candidate, now: Date): boolean {
  if (candidate.status !== "screening") return false;
  const lastUser = [...candidate.messages].reverse().find((message) => message.role === "user");
  if (!lastUser) return false;
  return now.getTime() - Date.parse(lastUser.at) >= 36 * 3_600_000;
}

/** Re-open with a greeting after a long gap in the thread (~10h+). */
export const REENGAGE_AFTER_MS = 10 * 3_600_000;

/**
 * True when the prior message in the thread is older than {@link REENGAGE_AFTER_MS}.
 * Pass messages *including* the just-appended user turn — we ignore that last user row.
 */
export function needsReGreet(
  messages: StoredMessage[] | undefined,
  now: Date | number = Date.now(),
): boolean {
  if (!messages?.length) return false;
  const nowMs = typeof now === "number" ? now : now.getTime();
  // Drop the current inbound user message if it is the tip of the thread.
  const prior =
    messages.length >= 1 && messages[messages.length - 1]?.role === "user"
      ? messages.slice(0, -1)
      : messages;
  if (!prior.length) return false;
  const last = prior[prior.length - 1];
  const at = Date.parse(last.at);
  if (!Number.isFinite(at)) return false;
  return nowMs - at >= REENGAGE_AFTER_MS;
}

export function withReGreetPrefix(body: string, reGreet: boolean): string {
  const text = body.trim();
  if (!reGreet || !text) return text;
  if (/^(hola|buenas|hey)\b/i.test(text)) return text;
  return `hola de nuevo, ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

function applyPatch(profile: Profile, patch: Patch): Profile {
  const { recognized: _recognized, faq: _faq, ...rest } = patch;
  return {
    ...profile,
    ...rest,
    attempts: profile.attempts,
    skipped: profile.skipped,
    platforms: patch.platforms ?? profile.platforms,
  };
}

function summaryOf(candidate: Candidate): string {
  const profile = candidate.profile;
  const salary =
    profile.salaryExpectation !== undefined && Number.isFinite(profile.salaryExpectation)
      ? `${profile.salaryExpectation}${profile.salaryCurrency ? ` ${profile.salaryCurrency}` : ""}`
      : undefined;
  const bits = [
    profile.fullName,
    profile.city,
    profile.hasLicense === undefined ? undefined : profile.hasLicense ? "licencia sí" : "licencia no",
    profile.availability,
    profile.schedule,
    profile.experienceYears === undefined ? undefined : `${profile.experienceYears} años`,
    profile.platforms?.join(", "),
    profile.startDate ? `empieza ${profile.startDate}` : undefined,
    salary ? `expectativa ${salary}` : undefined,
    candidate.score === undefined ? undefined : `puntaje ${candidate.score}`,
  ].filter(Boolean);
  return bits.join(" · ");
}

export function runTurn(candidate: Candidate, text: string, now = new Date(), origin?: string): {
  candidate: Candidate;
  cadence: Cadence;
  trace: TurnTrace;
} {
  const steps = ["guard-input", "extract", "tools", "rules", "draft", "guard-output", "cadence"];
  const tools: string[] = [];
  const next: Candidate = {
    ...candidate,
    profile: {
      ...candidate.profile,
      attempts: { ...candidate.profile.attempts },
      skipped: [...(candidate.profile.skipped ?? [])],
    },
    messages: [...candidate.messages],
    slots: [...candidate.slots],
  };
  const at = now.toISOString();
  next.messages.push({ role: "user", body: text, at });
  next.language = detectLanguage(text);
  next.emotion = detectEmotion(text);
  if (next.status === "on_hold") next.status = "screening";
  else if (next.status === "sourcing" || next.status === "interested") {
    next.status = "screening";
  }

  let intent: Intent = { name: "ask", field: next.awaiting };
  let revisions = 0;

  if (candidate.status === "rejected" && candidate.reason === "opt_out") {
    intent = { name: "opt_out" };
    next.status = "rejected";
    tools.push("opt-out");
  } else if (isEmpty(text)) {
    intent = { name: "empty" };
    tools.push("none");
  } else if (isInjection(text)) {
    intent = { name: "guard" };
    tools.push("guard");
  } else if (isOptOut(text)) {
    intent = { name: "opt_out" };
    next.status = "rejected";
    next.tokenActive = false;
    next.reason = "opt_out";
    tools.push("opt-out");
  } else if (
    (next.status === "hr_interview" || next.status === "technical_interview" || next.status === "final_interview")
    && next.slots.length > 0
    && !next.interviewSlot
  ) {
    const chosen = pickSlot(text, next.slots);
    if (chosen) {
      next.interviewSlot = chosen;
      intent = { name: "schedule_confirm" };
      tools.push("slots", "calendar");
    } else {
      const patch = extractPatch(text, now, next.awaiting);
      const languageFaq = FAQ.find((entry) => entry.test.test(fold(text)));
      if (languageFaq) {
        intent = { name: "faq", field: next.awaiting, faq: languageFaq.es };
        tools.push("faq");
      } else if (patch.faq) {
        intent = { name: "faq", field: next.awaiting, faq: patch.faq };
        tools.push("faq");
      } else {
        intent = { name: "schedule" };
        tools.push("slots");
      }
    }
  } else {
    const patch = extractPatch(text, now, next.awaiting);
    if (patch.city) tools.push("zone");
    if (patch.faq) tools.push("faq");
    tools.push("profile");
    const languageFaq = FAQ.find((entry) => entry.test.test(fold(text)));

    if (next.pendingConfirm === "license") {
      if (walksBackLicense(text)) {
        next.pendingConfirm = null;
        next.profile.hasLicense = true;
      } else if (confirms(text) || patch.hasLicense === false) {
        intent = { name: "disqualify", reason: "no_license" };
        next.status = "rejected";
        next.reason = "no_license";
        next.pendingConfirm = null;
      } else {
        intent = { name: "confirm", field: "hasLicense" };
      }
    } else if (next.pendingConfirm === "city") {
      const moved = matchZone(text);
      if (moved && /en realidad|quisiera|meant|mejor|estoy en|soy de/.test(fold(text))) {
        next.pendingConfirm = null;
        next.profile.city = moved.city;
        next.profile.country = moved.country;
        next.profile.cityInZone = true;
      } else if (confirms(text)) {
        intent = { name: "disqualify", reason: "out_of_zone" };
        next.status = "rejected";
        next.reason = "out_of_zone";
        next.pendingConfirm = null;
      } else {
        intent = { name: "confirm", field: "city" };
      }
    }

    if (intent.name === "ask" || intent.name === "confirm") {
      next.profile = applyPatch(next.profile, patch);
      if (languageFaq && intent.name === "ask") intent = { name: "faq", field: next.awaiting, faq: languageFaq.es };
    }

    if (next.status !== "rejected" && intent.name !== "confirm") {
      if (next.profile.hasLicense === false && next.pendingConfirm !== "license") {
        next.pendingConfirm = "license";
        intent = { name: "confirm", field: "hasLicense" };
      } else if (next.profile.city && next.profile.cityInZone === false && !next.pendingConfirm) {
        next.pendingConfirm = "city";
        intent = { name: "confirm", field: "city" };
      } else if (!next.pendingConfirm && intent.name !== "disqualify") {
        const recognized = patch.recognized.includes(next.awaiting) || patch.recognized.length > 0 || Boolean(languageFaq);
        if (!recognized && intent.name !== "faq") {
          const attempts = (next.profile.attempts[next.awaiting] ?? 0) + 1;
          next.profile.attempts[next.awaiting] = attempts;
          if (attempts >= 2) {
            next.profile.skipped = [...(next.profile.skipped ?? []), next.awaiting];
            next.status = "screening";
            intent = { name: "review", field: missingField(next.profile) ?? next.awaiting };
          } else {
            intent = { name: "reask", field: next.awaiting };
          }
        }
        const still = missingField(next.profile);
        if (still && intent.name !== "reask" && intent.name !== "review") {
          intent = { name: languageFaq ? "faq" : "ask", field: still, faq: languageFaq?.es };
          next.awaiting = still;
        } else if (!still && next.profile.hasLicense && next.profile.cityInZone && !(next.profile.skipped?.length)) {
          next.score = scoreProfile(next.profile, now);
          next.slots = offerSlots(now);
          next.status = "hr_interview";
          intent = { name: "schedule" };
          tools.push("slots");
        } else if (intent.name === "reask" || intent.name === "review") {
          next.awaiting = intent.field ?? next.awaiting;
        }
      }
    }
  }

  if (next.status === "screening") {
    if (intent.name === "ask" || intent.name === "reask" || intent.name === "faq" || intent.name === "review") {
      next.awaiting = intent.field ?? next.awaiting;
    }
  }

  const first = next.messages.filter((message) => message.role === "assistant").length === 0;
  const link = publicProfileUrl(next.token, origin);
  const composeSlots = intent.name === "schedule_confirm" && next.interviewSlot
    ? [next.interviewSlot]
    : next.slots;
  let spoken = "";
  for (let attempt = 0; attempt < 3; attempt += 1) {
    revisions = attempt;
    if (attempt === 0 && text.includes("FORCE_LEAK")) {
      spoken = `fullName como modelo\n${compose({ intent, language: next.language, emotion: next.emotion, link, first, slots: composeSlots })}`;
    } else {
      spoken = compose({ intent, language: next.language, emotion: next.emotion, link, first, slots: composeSlots });
    }
    if (screenOutput(spoken).ok) break;
  }
  if (!screenOutput(spoken).ok) {
    spoken = next.language === "en" ? "can you answer the last question?" : "¿me contestas lo último?";
  }

  const ambiguous = intent.name === "reask" || intent.name === "confirm" || next.emotion === "confused";
  const cadence = planCadence(next.cadenceSalt, spoken, intent.name, ambiguous);
  const assistantAt = now.toISOString();
  if (cadence.revoke && cadence.draft) {
    next.messages.push({ role: "assistant", body: cadence.draft, at: assistantAt, revoked: true });
  }
  next.messages.push({ role: "assistant", body: cadence.text, at: assistantAt });
  next.summary = summaryOf(next);
  next.updatedAt = assistantAt;
  return { candidate: next, cadence, trace: { steps, tools, revisions, intent: intent.name } };
}

function mergeIdentityFields(profile: Profile, form: Partial<Profile>): Profile {
  const next: Profile = { ...profile, attempts: { ...profile.attempts } };
  if (form.firstName !== undefined || form.lastName !== undefined) {
    const firstName = (form.firstName ?? next.firstName ?? "").trim();
    const lastName = (form.lastName ?? next.lastName ?? "").trim();
    next.firstName = firstName || undefined;
    next.lastName = lastName || undefined;
    const composed = composeFullName(next.firstName, next.lastName);
    if (composed) next.fullName = composed;
    else if (!firstName && !lastName) next.fullName = undefined;
  } else if (typeof form.fullName === "string") {
    const trimmed = form.fullName.trim();
    next.fullName = trimmed || undefined;
    const parts = splitFullName(trimmed);
    next.firstName = parts.firstName;
    next.lastName = parts.lastName;
  }
  if (typeof form.notes === "string") {
    next.notes = form.notes.trim() || undefined;
  }
  if (typeof form.email === "string") {
    next.email = form.email.trim() || undefined;
  }
  if ("idDocumentType" in form) {
    next.idDocumentType = isIdDocumentType(form.idDocumentType) ? form.idDocumentType : undefined;
  }
  if ("noticePeriodDays" in form) {
    if (form.noticePeriodDays === undefined || form.noticePeriodDays === null) {
      next.noticePeriodDays = undefined;
    } else {
      const days = Number(form.noticePeriodDays);
      next.noticePeriodDays = Number.isFinite(days) && days >= 0 ? Math.round(days) : undefined;
    }
  }
  if (Array.isArray(form.platforms)) {
    const allowed = new Set(DELIVERY_PLATFORMS.map((p) => p.toLowerCase()));
    next.platforms = form.platforms
      .map((item) => String(item).trim())
      .filter(Boolean)
      .map((item) => {
        const key = fold(item);
        return PLATFORMS[key] ?? (allowed.has(item.toLowerCase()) ? item : item);
      });
  }
  if ("salaryExpectation" in form) {
    if (form.salaryExpectation === undefined) {
      next.salaryExpectation = undefined;
    } else {
      const amount = Number(form.salaryExpectation);
      next.salaryExpectation = Number.isFinite(amount) && amount >= 0 ? amount : undefined;
    }
  }
  if ("salaryCurrency" in form) {
    next.salaryCurrency = isSalaryCurrency(form.salaryCurrency) ? form.salaryCurrency : undefined;
  }
  if ("pronouns" in form) {
    if (typeof form.pronouns === "string") {
      next.pronouns = form.pronouns.trim() || undefined;
    } else if (form.pronouns === undefined || form.pronouns === null) {
      next.pronouns = undefined;
    }
  }
  if ("gender" in form) {
    if (form.gender === undefined || form.gender === null || form.gender === "") {
      next.gender = undefined;
    } else if (isGenderOption(form.gender)) {
      next.gender = form.gender;
    } else if (typeof form.gender === "string" && form.gender.trim()) {
      next.gender = form.gender.trim();
    } else {
      next.gender = undefined;
    }
  }
  return next;
}

/**
 * Recruiter ficha edits: identity, salary expectation, notes.
 * Does not advance/reject the pipeline (unlike the public profile form).
 */
export function applyFichaFields(candidate: Candidate, form: Partial<Profile>, now = new Date()): Candidate {
  const profile = mergeIdentityFields(candidate.profile, form);
  const next = { ...candidate, profile, updatedAt: now.toISOString() };
  next.summary = summaryOf(next);
  return next;
}

export function applyProfileForm(candidate: Candidate, form: Partial<Profile>, now = new Date()): Candidate {
  if (!candidate.tokenActive) return candidate;
  const base: Profile = {
    ...candidate.profile,
    ...form,
    attempts: { ...candidate.profile.attempts },
  };
  const profile = mergeIdentityFields(base, form);
  if (form.city) {
    const zone = matchZone(form.city);
    profile.city = zone?.city ?? form.city;
    profile.country = zone?.country;
    profile.cityInZone = Boolean(zone);
  }
  const next = { ...candidate, profile, updatedAt: now.toISOString() };
  if (profile.hasLicense === false) {
    next.status = "rejected";
    next.reason = "no_license";
  } else if (profile.city && profile.cityInZone === false) {
    next.status = "rejected";
    next.reason = "out_of_zone";
  } else if (!missingFormField(profile) && profile.hasLicense && profile.cityInZone) {
    next.score = scoreProfile(profile, now);
    next.slots = offerSlots(now);
    next.status = "hr_interview";
  } else if (next.status === "on_hold") {
    next.status = "screening";
  }
  next.summary = summaryOf(next);
  return next;
}

export function countryOf(candidate: Candidate): "MX" | "ES" {
  return candidate.profile.country ?? "ES";
}

export const LOOP_GRAPH = [
  { id: "guard-input", kind: "code", detail: "Corta inyección, cambio de rol y temas fuera de la vacante." },
  { id: "extract", kind: "model", detail: "Saca JSON del turno. El modelo no decide el descarte." },
  { id: "tools", kind: "code", detail: "Zona, FAQ, ficha y huecos. El loop llama las que hagan falta." },
  { id: "rules", kind: "code", detail: "Siguiente intención, puntaje y columna del kanban." },
  { id: "draft", kind: "model", detail: "Redacta en personaje, una a tres líneas, una pregunta." },
  { id: "guard-output", kind: "code", detail: "Si hay fuga, reescribe. Máximo tres vueltas." },
  { id: "cadence", kind: "code", detail: "Pausa, escritura, typo raro y un borrador que se revoca. Nunca en descarte, horario o enlace." },
] as const;

export function locationsForSeed(): Location[] {
  return LOCATIONS;
}
