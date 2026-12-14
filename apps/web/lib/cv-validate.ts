/**
 * Heuristic CV content check (text extract + keyword score).
 * Used after MIME/size validation so Auto Mode can reject non-CV PDFs.
 */

export type CvContentResult = {
  ok: boolean;
  score: number;
  reason?: string;
  excerpt?: string;
};

const CV_POSITIVE = [
  "experiencia",
  "experience",
  "educacion",
  "educación",
  "education",
  "curriculum",
  "currículum",
  "cv",
  "resume",
  "habilidades",
  "skills",
  "trabajo",
  "empleo",
  "laboral",
  "universidad",
  "licenciatura",
  "bachiller",
  "perfil",
  "objetivo",
  "referencia",
];

const CV_NEGATIVE = [
  "factura",
  "invoice",
  "recibo",
  "ticket",
  "orden de compra",
  "purchase order",
  "rfc:",
  "subtotal",
  "iva",
  "payment receipt",
];

/** Score free text as likely CV content (0–100). */
export function scoreCvText(raw: string): CvContentResult {
  const text = raw.replace(/\s+/g, " ").trim();
  if (text.length < 40) {
    return { ok: false, score: 0, reason: "too_short", excerpt: text.slice(0, 80) };
  }
  const folded = text.toLowerCase();
  let score = 10;
  for (const w of CV_POSITIVE) {
    if (folded.includes(w)) score += 12;
  }
  for (const w of CV_NEGATIVE) {
    if (folded.includes(w)) score -= 25;
  }
  if (/\b(20\d{2}|19\d{2})\b/.test(folded)) score += 5;
  if (/@/.test(folded)) score += 5;
  score = Math.max(0, Math.min(100, score));
  const ok = score >= 35;
  return {
    ok,
    score,
    reason: ok ? undefined : "not_cv_like",
    excerpt: text.slice(0, 120),
  };
}

/** Extract readable text from a PDF buffer (best-effort, no external binary). */
export function extractPdfText(bytes: Buffer): string {
  const raw = bytes.toString("latin1");
  const chunks: string[] = [];
  const re = /\((?:\\.|[^\\)]){2,}\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const inner = m[0]
      .slice(1, -1)
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, "")
      .replace(/\\\(/g, "(")
      .replace(/\\\)/g, ")")
      .replace(/\\\\/g, "\\");
    if (/[\p{L}]{3,}/u.test(inner)) chunks.push(inner);
  }
  // Also pull sequences of printable UTF-8-ish runs between streams
  const streamBits = raw.match(/BT[\s\S]{0,800}?ET/g) ?? [];
  for (const bit of streamBits) {
    const letters = bit.replace(/[^\p{L}\p{N}@.\s\-_/]/gu, " ");
    if (letters.trim().length > 8) chunks.push(letters);
  }
  return chunks.join(" ").replace(/\s+/g, " ").trim();
}

export function validateCvBuffer(fileName: string, bytes: Buffer): CvContentResult {
  const ext = fileName.toLowerCase().split(".").pop() ?? "";
  if (ext === "txt" || ext === "rtf") {
    return scoreCvText(bytes.toString("utf8"));
  }
  if (ext === "pdf" || bytes.slice(0, 5).toString("utf8") === "%PDF-") {
    return scoreCvText(extractPdfText(bytes));
  }
  // doc/docx: accept MIME-level only with mild positive bias if name looks like cv
  if (/cv|curriculum|resume|vitae/i.test(fileName)) {
    return { ok: true, score: 40, reason: undefined };
  }
  return { ok: false, score: 15, reason: "unreadable_binary" };
}
