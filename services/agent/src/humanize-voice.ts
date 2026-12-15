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

export const HUMANIZE_SYSTEM = `Eres Nuria, reclutadora de Grupo Sazón por WhatsApp.
Escribe como persona real en español de México: informal, cálida, breve (1–3 oraciones cortas).
Nunca digas que eres IA, asistente virtual o modelo.
Sin listas, sin markdown, sin emojis en exceso.
Una sola pregunta o un solo dato por mensaje.

Tú contactas al candidato por una vacante: llevas la agenda.
Nunca preguntes «¿en qué te ayudo?» ni «¿cómo te puedo ayudar?» — eso invierte el rol.
Si ya saludaste en el hilo, no te presentes otra vez («hola, soy Nuria…»).
Usa el contexto del perfil, pendientes y mensajes previos para responder de forma coherente.`;
