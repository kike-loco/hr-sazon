import { humanizeRules } from "./humanize-voice.ts";

export type AiScanResult = {
  pass: boolean;
  score: number;
  reasons: string[];
};

/** Heuristic "how AI does this sound" — higher = worse. */
export function scanAiVoice(text: string): AiScanResult {
  const reasons: string[] = [];
  let score = 0;
  const trimmed = text.trim();
  if (!trimmed) {
    return { pass: false, score: 100, reasons: ["empty"] };
  }

  if (/como\s+(una?\s+)?(ia|inteligencia)|asistente\s+virtual|language\s+model/i.test(trimmed)) {
    score += 40;
    reasons.push("ai_self");
  }
  if (/```|^\s*#{1,3}\s|^\s*[-*]\s/m.test(trimmed)) {
    score += 25;
    reasons.push("markdown");
  }
  const sentences = trimmed.split(/[.!?…]+/).map((s) => s.trim()).filter(Boolean);
  const avgLen =
    sentences.reduce((sum, s) => sum + s.split(/\s+/).length, 0) / Math.max(1, sentences.length);
  if (avgLen > 28) {
    score += 15;
    reasons.push("long_sentences");
  }
  if (sentences.length > 4) {
    score += 15;
    reasons.push("too_many_sentences");
  }
  if (/\b(además|adicionalmente|por\s+otro\s+lado|en\s+conclusión|sin\s+embargo)\b/i.test(trimmed)) {
    score += 10;
    reasons.push("formal_connectors");
  }
  if (trimmed.length > 420) {
    score += 10;
    reasons.push("long_message");
  }

  return { pass: score < 35, score, reasons };
}

export function repairForScan(text: string): string {
  return humanizeRules(text);
}
