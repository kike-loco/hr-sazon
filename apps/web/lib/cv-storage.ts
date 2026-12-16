import { randomUUID } from "node:crypto";
import { extname } from "node:path";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getStorage } from "firebase-admin/storage";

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

const CONTENT_TYPE: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".rtf": "application/rtf",
  ".txt": "text/plain",
  ".odt": "application/vnd.oasis.opendocument.text",
};

export type CvSaveError = "type" | "size" | "empty" | "storage";

export type CvSaveResult =
  | { ok: true; cvUrl: string; fileName: string; objectPath: string }
  | { ok: false; error: CvSaveError };

export type CvReadResult =
  | { ok: true; bytes: Buffer; contentType: string; fileName: string }
  | { ok: false; error: "missing" | "storage" };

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

export function cvObjectPath(candidateId: string, storedName: string): string {
  return `cvs/${candidateId}/${storedName}`;
}

export function cvDownloadPath(candidateId: string): string {
  return `/api/candidates/${encodeURIComponent(candidateId)}/cv`;
}

export function objectPathFromCvUrl(cvUrl: string | undefined | null): string | null {
  const raw = (cvUrl ?? "").trim();
  if (!raw) return null;
  if (raw.startsWith("cvs/")) return raw;
  if (raw.startsWith("storage:")) {
    const path = raw.slice("storage:".length).trim();
    return path.startsWith("cvs/") ? path : null;
  }
  return null;
}

function projectId(): string {
  return (
    process.env.FIREBASE_PROJECT_ID
    || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
    || "hr-challenge-hr"
  ).trim();
}

function storageBucketName(): string {
  const explicit = process.env.FIREBASE_STORAGE_BUCKET?.trim();
  if (explicit) return explicit.replace(/^gs:\/\//, "");
  return `${projectId()}.appspot.com`;
}

function emulatorHost(): string {
  return (process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? "").trim().replace(/^https?:\/\//, "");
}

function parseServiceAccount(): Record<string, unknown> | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function adminApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;
  const bucket = storageBucketName();
  const emulator = emulatorHost();
  if (emulator) {
    process.env.FIREBASE_STORAGE_EMULATOR_HOST = emulator;
    return initializeApp({ projectId: projectId(), storageBucket: bucket });
  }
  const account = parseServiceAccount();
  if (account) {
    return initializeApp({
      credential: cert(account as Parameters<typeof cert>[0]),
      projectId: projectId(),
      storageBucket: bucket,
    });
  }
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) {
    return initializeApp({ projectId: projectId(), storageBucket: bucket });
  }
  throw new Error("storage");
}

function bucket() {
  return getStorage(adminApp()).bucket();
}

/**
 * Persist a CV in Firebase Storage. Local runs must set FIREBASE_STORAGE_EMULATOR_HOST.
 * Production uses a service account / ADC against the project bucket.
 */
export async function saveCandidateCvFile(
  candidateId: string,
  fileName: string,
  mimeType: string,
  bytes: Buffer,
): Promise<CvSaveResult> {
  if (!bytes.length) return { ok: false, error: "empty" };
  if (bytes.length > CV_MAX_BYTES) return { ok: false, error: "size" };
  if (!isAllowedCvFile(fileName, mimeType)) return { ok: false, error: "type" };

  const ext = extname(fileName).toLowerCase() || ".pdf";
  const safe = sanitizeBaseName(fileName.replace(extname(fileName), ""));
  const stored = `${candidateId}-${Date.now()}-${randomUUID().slice(0, 8)}-${safe}${ext}`;
  const objectPath = cvObjectPath(candidateId, stored);
  try {
    await bucket().file(objectPath).save(bytes, {
      resumable: false,
      contentType: CONTENT_TYPE[ext] || mimeType || "application/octet-stream",
      metadata: {
        cacheControl: "private, max-age=0",
        metadata: { candidateId, originalName: fileName },
      },
    });
  } catch {
    return { ok: false, error: "storage" };
  }
  return {
    ok: true,
    cvUrl: objectPath,
    fileName: stored,
    objectPath,
  };
}

export async function readCandidateCvFile(cvUrl: string | undefined | null): Promise<CvReadResult> {
  const objectPath = objectPathFromCvUrl(cvUrl);
  if (!objectPath) return { ok: false, error: "missing" };
  try {
    const file = bucket().file(objectPath);
    const [exists] = await file.exists();
    if (!exists) return { ok: false, error: "missing" };
    const [bytes] = await file.download();
    const [metadata] = await file.getMetadata();
    const ext = extname(objectPath).toLowerCase();
    return {
      ok: true,
      bytes,
      contentType: metadata.contentType || CONTENT_TYPE[ext] || "application/octet-stream",
      fileName: objectPath.split("/").pop() || "cv.pdf",
    };
  } catch {
    return { ok: false, error: "storage" };
  }
}
