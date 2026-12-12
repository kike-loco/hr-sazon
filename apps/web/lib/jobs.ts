import {
  LOCKED_REQUIRED_FIELDS,
  normalizeRequiredFields,
  type ScreeningFieldId,
} from "@sazon/screening";

export const JOB_STATUSES = ["open", "filled", "closed", "on_hold"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export type { ScreeningFieldId };

export type Job = {
  id: string;
  title: string;
  /** Job description URL. */
  jdUrl: string;
  contact: string;
  location: string;
  /** e.g. full-time, part-time, contract */
  employmentType: string;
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
    || typeof row.employmentType !== "string"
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
