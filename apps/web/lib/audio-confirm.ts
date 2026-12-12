/** Affirm / deny helpers for pending audio transcript confirmation. */

// Avoid `\b` — it breaks on accented tokens like "sí" in JS.
const AFFIRM =
  /^(sí|si|sip|sep|ok|okay|vale|correcto|exacto|eso|claro|afirmativo|esta\s*bien|está\s*bien|ta\s*bien|así\s*es|asi\s*es|perfecto|dale|va)([!.\s]|$)/i;

const DENY =
  /^(no|nop|nel|incorrecto|mal|erro+r|nope|negativo)([!.\s]|$)/i;

export function isAudioAffirmation(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 48) return false;
  return AFFIRM.test(t);
}

export function isAudioDenial(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 48) return false;
  return DENY.test(t) && !AFFIRM.test(t);
}

export function audioConfirmReply(transcript: string): string {
  const clip = transcript.trim().slice(0, 280);
  return `te escuché así: «${clip}». ¿está bien o me lo corriges?`;
}

export function audioDeniedReply(): string {
  return "ok, ¿me lo escribes o me mandas otra nota de voz?";
}
