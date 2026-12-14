import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";

/** Max CV upload size (10 MB). */
export const CV_MAX_BYTES = 10 * 1024 * 1024;

const ALLOWED_EXT = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".rtf",
  ".txt",
  ".odt",
]);

const ALLOWED_MIME = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/rtf",
  "text/rtf",
  "text/plain",
  "application/vnd.oasis.opendocument.text",
  "application/octet-stream",
]);

export type CvSaveError = "type" | "size" | "empty";

export type CvSaveResult =
  | { ok: true; cvUrl: string; fileName: string }
  | { ok: false; error: CvSaveError };

function uploadsRoot(): string {
  return resolve(process.cwd(), "public", "uploads", "cvs");
}

function sanitizeBaseName(name: string): string {
  const base = name.replace(/[/\\?%*:|"<>]/g, "_").trim() || "cv";
  return base.slice(0, 80);
}

/** Validate MIME/extension for a recruiter CV upload. */
export function isAllowedCvFile(fileName: string, mimeType: string): boolean {
  const ext = extname(fileName).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) return false;
  const mime = (mimeType || "").toLowerCase().trim();
  if (!mime || mime === "application/octet-stream") return true;
  return ALLOWED_MIME.has(mime);
}

/**
 * Persist a CV under `public/uploads/cvs/` and return a public `/uploads/cvs/…` URL.
 */
export function saveCandidateCvFile(
  candidateId: string,
  fileName: string,
  mimeType: string,
  bytes: Buffer,
): CvSaveResult {
  if (!bytes.length) return { ok: false, error: "empty" };
  if (bytes.length > CV_MAX_BYTES) return { ok: false, error: "size" };
  if (!isAllowedCvFile(fileName, mimeType)) return { ok: false, error: "type" };

  const ext = extname(fileName).toLowerCase() || ".pdf";
  const safe = sanitizeBaseName(fileName.replace(extname(fileName), ""));
  const stored = `${candidateId}-${Date.now()}-${randomUUID().slice(0, 8)}-${safe}${ext}`;
  const dir = uploadsRoot();
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, stored), bytes);
  return {
    ok: true,
    cvUrl: `/uploads/cvs/${stored}`,
    fileName: stored,
  };
}
