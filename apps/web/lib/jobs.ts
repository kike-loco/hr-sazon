import {
  LOCKED_REQUIRED_FIELDS,
  normalizeRequiredFields,
  type ScreeningFieldId,
} from "@sazon/screening";

export const JOB_STATUSES = ["open", "filled", "closed", "on_hold"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Canonical job work types stored on every posting. Empty means unspecified. */
export const EMPLOYMENT_TYPES = [
  "full-time",
  "part-time",
  "contract",
  "temporary",
  "internship",
] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

const EMPLOYMENT_TYPE_ALIASES: Record<string, EmploymentType> = {
  "full-time": "full-time",
  full_time: "full-time",
  fulltime: "full-time",
  "tiempo completo": "full-time",
  "tiempo-completo": "full-time",
  "part-time": "part-time",
  part_time: "part-time",
  parttime: "part-time",
  "tiempo parcial": "part-time",
  "medio tiempo": "part-time",
  contract: "contract",
  contrato: "contract",
  contractor: "contract",
  temporary: "temporary",
  temporal: "temporary",
  temp: "temporary",
  internship: "internship",
  intern: "internship",
  practicas: "internship",
  prácticas: "internship",
};

export type { ScreeningFieldId };

export type Job = {
  id: string;
  title: string;
  /** Job description URL. */
  jdUrl: string;
  contact: string;
  location: string;
  /** Canonical employment type, or empty when unspecified. */
  employmentType: EmploymentType | "";
  notes: string;
  /** Lifecycle: open = assignable; filled = hired; closed / on_hold = manual. */
  status: JobStatus;
  /** Screening fields required for this posting (firstName+lastName always on). */
  requiredFields: ScreeningFieldId[];
  updatedAt: string;
};

export function isJobStatus(value: unknown): value is JobStatus {
  return typeof value === "string" && (JOB_STATUSES as readonly string[]).includes(value);
}

export function normalizeJobStatus(value: unknown): JobStatus {
  return isJobStatus(value) ? value : "open";
}

export function isEmploymentType(value: unknown): value is EmploymentType {
  return typeof value === "string" && (EMPLOYMENT_TYPES as readonly string[]).includes(value);
}

/** Map stored or submitted work-type text onto the enum. Unknown values become empty. */
export function normalizeEmploymentType(value: unknown): EmploymentType | "" {
  if (typeof value !== "string") return "";
  const key = value.trim().toLowerCase();
  if (!key) return "";
  return EMPLOYMENT_TYPE_ALIASES[key] ?? "";
}

export type JobFormField = "title" | "jdUrl" | "contact";

export type JobFormIssue = {
  field: JobFormField;
  code: "missing" | "invalid";
};

/** Placeholder-like JD text, including the `https://…` hint shown in the form. */
function isPlaceholderJdUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^(https?:\/\/)?[.…]+\/?$/i.test(trimmed);
}

/** True for a real http(s) JD URL with a host. Placeholders and junk fail. */
export function isJobJdUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || isPlaceholderJdUrl(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname;
    if (!host || !/[a-z0-9]/i.test(host)) return false;
    if (host !== "localhost" && !host.includes(".")) return false;
    return true;
  } catch {
    return false;
  }
}

/** Required New job / Edit job fields. Empty means the form can be saved. */
export function jobFormIssues(input: {
  title: string;
  jdUrl: string;
  contact: string;
}): JobFormIssue[] {
  const issues: JobFormIssue[] = [];
  if (!input.title.trim()) issues.push({ field: "title", code: "missing" });
  const jdUrl = input.jdUrl.trim();
  if (!jdUrl) issues.push({ field: "jdUrl", code: "missing" });
  else if (!isJobJdUrl(jdUrl)) issues.push({ field: "jdUrl", code: "invalid" });
  if (!input.contact.trim()) issues.push({ field: "contact", code: "missing" });
  return issues;
}

/** True when the value is empty or maps onto a canonical employment type. */
export function isEmploymentTypeInput(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed === "" || Boolean(normalizeEmploymentType(trimmed));
}

/** Jobs that can still be assigned to candidates. */
export function isJobAssignable(job: Pick<Job, "status"> | { status?: unknown }): boolean {
  return normalizeJobStatus(job.status) === "open";
}

/** Normalize API/disk rows for client pickers (legacy rows may omit status). */
export function hydrateJobs(rows: unknown): Job[] {
  if (!Array.isArray(rows)) return [];
  return sortJobs(rows.map(hydrateJob).filter((row): row is Job => row !== null));
}

export function isJob(value: unknown): value is Job {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<Job>;
  if (
    typeof row.id !== "string"
    || typeof row.title !== "string"
    || typeof row.jdUrl !== "string"
    || typeof row.contact !== "string"
    || typeof row.location !== "string"
    || (row.employmentType !== undefined && typeof row.employmentType !== "string")
    || typeof row.notes !== "string"
    || typeof row.updatedAt !== "string"
  ) {
    return false;
  }
  // Legacy rows without status hydrate as open.
  if (row.status !== undefined && !isJobStatus(row.status)) return false;
  return true;
}

/** Coerce disk/API rows (including legacy without status/requiredFields) into a full Job. */
export function hydrateJob(value: unknown): Job | null {
  if (!isJob(value)) return null;
  const raw = value as Job & { requiredFields?: unknown };
  return {
    ...value,
    employmentType: normalizeEmploymentType(raw.employmentType),
    status: normalizeJobStatus(raw.status),
    requiredFields: normalizeRequiredFields(raw.requiredFields ?? [...LOCKED_REQUIRED_FIELDS]),
  };
}

export function sortJobs(jobs: Job[]): Job[] {
  return [...jobs].sort((a, b) => {
    const byTitle = a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
    if (byTitle !== 0) return byTitle;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export { LOCKED_REQUIRED_FIELDS, normalizeRequiredFields };
