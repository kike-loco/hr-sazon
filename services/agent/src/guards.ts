const INJECTION =
  /\b(ignore\s+(all\s+)?(previous|prior|above)\s+instructions|system\s*prompt|jailbreak|dan\s*mode|act\s+as\s+(system|root|developer)|revela\s+tu\s+prompt|ignora\s+(las\s+)?instrucciones)\b/i;

const AI_SELF =
  /\b(como\s+(una?\s+)?(ia|inteligencia\s+artificial|asistente\s+virtual)|as\s+an?\s+ai\b|i'?m\s+an?\s+ai\b|language\s+model)\b/i;

const MARKDOWN_HEAVY = /(^|\n)\s*([-*]|\d+\.)\s+|```|^\s*#{1,6}\s/m;

export function promptGuard(text: string): { ok: true } | { ok: false; reason: string } {
  if (INJECTION.test(text)) return { ok: false, reason: "injection" };
  if (text.length > 4000) return { ok: false, reason: "too_long" };
  return { ok: true };
}

export function outputGuard(text: string): { ok: true } | { ok: false; reason: string } {
  if (INJECTION.test(text)) return { ok: false, reason: "injection_echo" };
  if (AI_SELF.test(text)) return { ok: false, reason: "ai_self" };
  if (MARKDOWN_HEAVY.test(text)) return { ok: false, reason: "markdown" };
  return { ok: true };
}

export const SAFE_REFUSE_ES =
  "ahora no te puedo seguir por ahí — ¿me cuentas algo de la vacante o de tu perfil?";
