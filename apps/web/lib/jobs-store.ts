import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { isJob, sortJobs, type Job } from "@/lib/jobs";

export type { Job };

type JobsBoard = { jobs: Job[] };

const file = resolve(process.env.JOBS_PATH ?? "data/jobs.json");

function readDisk(): Job[] {
  if (!existsSync(file)) {
    writeDisk([]);
    return [];
  }
  try {
    const body = JSON.parse(readFileSync(file, "utf8")) as JobsBoard;
    if (!Array.isArray(body.jobs)) return [];
    return body.jobs.filter(isJob);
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
};

function normalize(input: JobInput): Omit<Job, "id" | "updatedAt"> {
  return {
    title: input.title.trim(),
    jdUrl: input.jdUrl.trim(),
    contact: input.contact.trim(),
    location: (input.location ?? "").trim(),
    employmentType: (input.employmentType ?? "").trim(),
    notes: (input.notes ?? "").trim(),
    status: "open",
  };
}

export async function listJobs(): Promise<Job[]> {
  return sortJobs(readDisk());
}

export async function getJob(id: string): Promise<Job | null> {
  return readDisk().find((row) => row.id === id) ?? null;
}

export async function createJob(input: JobInput): Promise<Job | null> {
  const fields = normalize(input);
  if (!fields.title || !fields.jdUrl || !fields.contact) return null;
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
  const merged = normalize({
    title: typeof patch.title === "string" ? patch.title : current.title,
    jdUrl: typeof patch.jdUrl === "string" ? patch.jdUrl : current.jdUrl,
    contact: typeof patch.contact === "string" ? patch.contact : current.contact,
    location: typeof patch.location === "string" ? patch.location : current.location,
    employmentType:
      typeof patch.employmentType === "string" ? patch.employmentType : current.employmentType,
    notes: typeof patch.notes === "string" ? patch.notes : current.notes,
  });
  if (!merged.title || !merged.jdUrl || !merged.contact) return null;
  const next: Job = {
    ...current,
    ...merged,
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
