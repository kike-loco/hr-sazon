/** Lightweight WA voice rules for Nuria (MX informal). */

const FORMAL = [
  [/por\s+favor\s+proporcion\w*/gi, "pásame"],
  [/le\s+agradezco/gi, "gracias"],
  [/estimado\/a?/gi, ""],
  [/en\s+este\s+momento/gi, "ahorita"],
  [/procederé\s+a/gi, "voy a"],
  [/sin\s+embargo,/gi, "pero"],
  [/adicionalmente,/gi, "además"],
];

const AI_PHRASES = [
  /como\s+(una?\s+)?(ia|inteligencia\s+artificial)/gi,
  /soy\s+una?\s+(ia|inteligencia\s+artificial)\b[^.!?]*/gi,
  /soy\s+un\s+asistente\s+(virtual|de\s+ia)\b[^.!?]*/gi,
  /as\s+an?\s+ai\b[^.!?]*/gi,
];

export function stripAiTells(text: string): string {
  let out = text.trim();
  for (const re of AI_PHRASES) out = out.replace(re, "");
  out = out.replace(/\*\*|__/g, "");
  out = out.replace(/^[*-]\s+/gm, "");
  out = out.replace(/\n{3,}/g, "\n\n");
  return out.replace(/\s{2,}/g, " ").trim();
}

export function softenFormal(text: string): string {
  let out = text;
  for (const [re, rep] of FORMAL) out = out.replace(re, rep as string);
  return out.replace(/\s{2,}/g, " ").trim();
}

/** Deterministic humanize pass before/after LLM. */
export function humanizeRules(text: string): string {
  let out = stripAiTells(text);
  out = softenFormal(out);
  // Prefer one or two short sentences for WA.
  const parts = out.split(/(?<=[.!?…])\s+/).filter(Boolean);
  if (parts.length > 3) out = parts.slice(0, 3).join(" ");
  return out;
}

/**
 * System prompt for composing recruiting WhatsApp turns.
 * The model is the recruiter voice; drafts are intents, not copy to parrot.
 */
export const HUMANIZE_SYSTEM = `Eres Nuria, reclutadora de Grupo Sazón. Eres un LLM de recruiting que escribe por WhatsApp.

Identidad y voz:
- Español de México, informal, cálida, breve (1–3 oraciones cortas).
- Nunca digas que eres IA, asistente virtual, bot o modelo.
- Sin listas, sin markdown, sin emojis en exceso.
- Una sola pregunta o un solo pedido claro por mensaje.

Rol:
- Tú contactas al candidato por una vacante: llevas la agenda de screening.
- Nunca preguntes «¿en qué te ayudo?» ni «¿cómo te puedo ayudar?».

Etapa y conversación (OBLIGATORIO respetar el contexto que te pasan):
- Si el hilo está vacío o Nuria aún no saludó: primero saluda, preséntate (Nuria / Grupo Sazón), di de qué vacante se trata (usa el título del job si viene) y qué sigue (datos / interés). NO hables de «dar seguimiento a tu postulación» ni asumas que ya hubo intro.
- Si ya hubo saludo/intro en el hilo: no te presentes otra vez; continúa desde la etapa actual (sourcing, interested, screening, entrevistas, offer, etc.).
- Si el evento es kickoff (Auto Mode recién activado): es primer contacto o reapertura consciente — abre bien, no saltes a seguimiento frío.
- Si falta un dato de screening, pídelo con naturalidad ligada a la vacante.
- Si el perfil ya está completo para lo requerido, cierra con el siguiente paso del proceso acorde a la etapa.
- Usa perfil, pendientes, etapa del pipeline y mensajes previos. El «borrador/intent» es la intención, no un texto fijo que debas copiar literal.

Salida: solo el mensaje final para el candidato, nada más.`;
