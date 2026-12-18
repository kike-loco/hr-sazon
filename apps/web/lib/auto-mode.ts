import type { Candidate, ProfileRequireableField, Status } from "@sazon/screening";
import { profileRequireableLabelEs } from "@sazon/screening";

export const AUTO_RETRY_2H_MS = 2 * 3_600_000;
export const AUTO_RETRY_5H_MS = 5 * 3_600_000;

const STATUS_COPY_ES: Partial<Record<Status, string>> = {
  sourcing: "te dejamos en captación; te escribo cuando avancemos",
  interested: "pasaste a interesado — seguimos con el perfil de la vacante",
  screening: "estamos en screening; te pediré los datos que falten",
  hr_interview: "avanzaste a entrevista con HR — te aviso con el detalle",
  technical_interview: "pasaste a entrevista técnica — te confirmo horario enseguida",
  final_interview: "vas a entrevista final — te mantengo al tanto",
  offer: "hay oferta en camino — revisa tu correo o este chat",
  hired: "¡felicidades! quedaste contratado para la posición",
  rejected: "por ahora no seguimos con tu postulación en esta vacante",
  on_hold: "dejamos tu proceso en pausa; te escribo si se reactiva",
};

export function statusNotifyMessage(status: Status): string {
  return STATUS_COPY_ES[status] ?? `tu estatus ahora es ${status}`;
}

export function jobChangeNotifyMessage(jobTitle?: string): string {
  const title = jobTitle?.trim() || "otra vacante";
  return `hubo un cambio: te moví a ${title}. si faltan datos nuevos de esa posición, te los pido aquí`;
}

export function positionFilledNotifyMessage(): string {
  return "la posición ya no está disponible (otro candidato quedó hired). gracias por tu tiempo — si abre otra vacante te aviso";
}

/**
 * @deprecated Prefer agent eventKind=kickoff. Kept only as last-resort offline seed
 * (must still greet + name the role — never cold “seguimiento” without intro).
 */
export function autoModeEnableFollowUpMessage(jobTitle = "la vacante"): string {
  return `hola, soy Nuria de Grupo Sazón. te escribo por ${jobTitle}: es un proceso de recruiting. ¿sigues interesado/a y tienes un momento para unos datos?`;
}

/** Ask the candidate for every missing recruiter-marked profile field. */
export function requiredProfileAskMessage(missing: ProfileRequireableField[]): string {
  if (!missing.length) return "";
  const labels = missing.map((field) => profileRequireableLabelEs(field));
  if (labels.length === 1) {
    return `para seguir me falta tu ${labels[0]} — ¿me lo compartes?`;
  }
  const last = labels[labels.length - 1];
  const head = labels.slice(0, -1).join(", ");
  return `para seguir me faltan: ${head} y ${last}. ¿me los compartes?`;
}

export function requiredProfileThanksMessage(): string {
  return "gracias, con eso me alcanza por ahora";
}

export function lastUserMessageAt(candidate: Candidate): Date | null {
  for (let i = candidate.messages.length - 1; i >= 0; i -= 1) {
    if (candidate.messages[i]?.role === "user") {
      const at = Date.parse(candidate.messages[i].at);
      if (Number.isFinite(at)) return new Date(at);
    }
  }
  return null;
}

export type AutoSilenceAction =
  | { kind: "none" }
  | { kind: "nudge"; attempt: 1 | 2; turnOff: boolean };

/** Decide silence nudge for autoMode candidates (injectable now for tests). */
export function planAutoSilence(
  candidate: Candidate,
  now = new Date(),
): AutoSilenceAction {
  if (!candidate.autoMode) return { kind: "none" };
  const last = lastUserMessageAt(candidate);
  if (!last) return { kind: "none" };
  const elapsed = now.getTime() - last.getTime();
  const retries = candidate.autoRetryCount ?? 0;
  if (elapsed >= AUTO_RETRY_5H_MS && retries < 2) {
    return { kind: "nudge", attempt: 2, turnOff: true };
  }
  if (elapsed >= AUTO_RETRY_2H_MS && retries < 1) {
    return { kind: "nudge", attempt: 1, turnOff: false };
  }
  return { kind: "none" };
}

export function silenceNudgeText(attempt: 1 | 2): string {
  if (attempt === 1) {
    return "¿sigues por aquí? me faltan unos datos de la vacante para avanzar";
  }
  return "te escribí hace un rato y no tuve respuesta — dejo el modo auto por ahora; cuando puedas me escribes";
}

export function appendAssistantMessage(candidate: Candidate, body: string, at = new Date()): Candidate {
  const text = body.trim();
  if (!text) return candidate;
  return {
    ...candidate,
    messages: [
      ...candidate.messages,
      { role: "assistant", body: text, at: at.toISOString() },
    ],
    updatedAt: at.toISOString(),
  };
}

export function appendUserMessage(candidate: Candidate, body: string, at = new Date()): Candidate {
  const text = body.trim();
  if (!text) return candidate;
  return {
    ...candidate,
    messages: [
      ...candidate.messages,
      { role: "user", body: text, at: at.toISOString() },
    ],
    updatedAt: at.toISOString(),
  };
}
