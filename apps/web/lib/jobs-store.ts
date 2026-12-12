import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import {
  hydrateJob,
  isJobStatus,
  LOCKED_REQUIRED_FIELDS,
  normalizeRequiredFields,
  sortJobs,
  type Job,
  type JobStatus,
  type ScreeningFieldId,
} from "@/lib/jobs";

export type { Job, JobStatus, ScreeningFieldId };

type JobsBoard = { jobs: unknown[] };

const file = resolve(process.env.JOBS_PATH ?? "data/jobs.json");

function readDisk(): Job[] {
  if (!existsSync(file)) {
    writeDisk([]);
    return [];
  }
  try {
    const body = JSON.parse(readFileSync(file, "utf8")) as JobsBoard;
    if (!Array.isArray(body.jobs)) return [];
    return body.jobs.map(hydrateJob).filter((row): row is Job => row !== null);
  } catch {
    return [];
  }
}

function writeDisk(jobs: Job[]) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ jobs }, null, 2));
}

export type JobInput = {
  title: string;
  jdUrl: string;
  contact: string;
  location?: string;
  employmentType?: string;
  notes?: string;
  status?: JobStatus;
  requiredFields?: ScreeningFieldId[];
};

type JobFields = Omit<Job, "id" | "updatedAt">;

function normalize(
  input: JobInput,
  statusFallback: JobStatus = "open",
  requiredFallback: ScreeningFieldId[] = [...LOCKED_REQUIRED_FIELDS],
): JobFields | null {
  const title = input.title.trim();
  const jdUrl = input.jdUrl.trim();
  const contact = input.contact.trim();
  if (!title || !jdUrl || !contact) return null;
  const status = isJobStatus(input.status) ? input.status : statusFallback;
  return {
    title,
    jdUrl,
    contact,
    location: (input.location ?? "").trim(),
    employmentType: (input.employmentType ?? "").trim(),
    notes: (input.notes ?? "").trim(),
    status,
    requiredFields: normalizeRequiredFields(input.requiredFields ?? requiredFallback),
  };
}

export async function listJobs(): Promise<Job[]> {
  return sortJobs(readDisk());
}

export async function getJob(id: string): Promise<Job | null> {
  return readDisk().find((row) => row.id === id) ?? null;
}

export async function createJob(input: JobInput): Promise<Job | null> {
  const fields = normalize(input, "open");
  if (!fields) return null;
  const row: Job = {
    id: randomUUID(),
    ...fields,
    updatedAt: new Date().toISOString(),
  };
  const all = readDisk();
  all.push(row);
  writeDisk(all);
  return row;
}

export async function updateJob(
  id: string,
  patch: Partial<JobInput>,
): Promise<Job | null> {
  const all = readDisk();
  const index = all.findIndex((row) => row.id === id);
  if (index < 0) return null;
  const current = all[index]!;
  const fields = normalize(
    {
      title: typeof patch.title === "string" ? patch.title : current.title,
      jdUrl: typeof patch.jdUrl === "string" ? patch.jdUrl : current.jdUrl,
      contact: typeof patch.contact === "string" ? patch.contact : current.contact,
      location: typeof patch.location === "string" ? patch.location : current.location,
      employmentType:
        typeof patch.employmentType === "string" ? patch.employmentType : current.employmentType,
      notes: typeof patch.notes === "string" ? patch.notes : current.notes,
      status: isJobStatus(patch.status) ? patch.status : current.status,
      requiredFields: Array.isArray(patch.requiredFields)
        ? patch.requiredFields
        : current.requiredFields,
    },
    current.status,
    current.requiredFields,
  );
  if (!fields) return null;
  const next: Job = {
    ...current,
    ...fields,
    updatedAt: new Date().toISOString(),
  };
  all[index] = next;
  writeDisk(all);
  return next;
}

/** Mark a job filled (no longer assignable) after a linked hire. */
export async function markJobFilled(id: string): Promise<Job | null> {
  const all = readDisk();
  const index = all.findIndex((row) => row.id === id);
  if (index < 0) return null;
  const current = all[index]!;
  if (current.status === "filled") return current;
  const next: Job = {
    ...current,
    status: "filled",
    updatedAt: new Date().toISOString(),
  };
  all[index] = next;
  writeDisk(all);
  return next;
}

export async function deleteJob(id: string): Promise<boolean> {
  const all = readDisk();
  const next = all.filter((row) => row.id !== id);
  if (next.length === all.length) return false;
  writeDisk(next);
  return true;
}
