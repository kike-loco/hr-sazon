import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { dgraphConfigured } from "@/lib/dgraph";
import { dgraphGraphql, graphqlErrorMessage } from "@/lib/dgraph-graphql";
import {
  hydrateJob,
  isEmploymentTypeInput,
  isJobStatus,
  LOCKED_REQUIRED_FIELDS,
  normalizeEmploymentType,
  normalizeRequiredFields,
  sortJobs,
  type EmploymentType,
  type Job,
  type JobStatus,
  type ScreeningFieldId,
} from "@/lib/jobs";

export type { Job, JobStatus, ScreeningFieldId };

type JobsBoard = { jobs: unknown[] };

const file = resolve(process.env.JOBS_PATH ?? "data/jobs.json");

const JOB_FIELDS = `
  id
  title
  jdUrl
  contact
  location
  employmentType
  notes
  status
  requiredFields
  updatedAt
`;

export type JobInput = {
  title: string;
  jdUrl: string;
  contact: string;
  location?: string;
  employmentType?: EmploymentType | "" | string;
  notes?: string;
  status?: JobStatus;
  requiredFields?: unknown;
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
  if (!isEmploymentTypeInput(input.employmentType ?? "")) return null;
  return {
    title,
    jdUrl,
    contact,
    location: (input.location ?? "").trim(),
    employmentType: normalizeEmploymentType(input.employmentType ?? ""),
    notes: (input.notes ?? "").trim(),
    status,
    requiredFields: normalizeRequiredFields(input.requiredFields ?? requiredFallback),
  };
}

function rowFromGraphql(raw: Record<string, unknown>): Job | null {
  return hydrateJob({
    ...raw,
    updatedAt:
      typeof raw.updatedAt === "string"
        ? raw.updatedAt
        : raw.updatedAt
          ? new Date(String(raw.updatedAt)).toISOString()
          : new Date().toISOString(),
  });
}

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

async function listJobsGraphql(): Promise<Job[] | null> {
  const body = await dgraphGraphql<{ queryJob: Record<string, unknown>[] }>(
    `query { queryJob { ${JOB_FIELDS} } }`,
  );
  const err = graphqlErrorMessage(body);
  if (err) {
    if (/Cannot query field|type.*Job|Unknown type/i.test(err)) return null;
    throw new Error(err);
  }
  const rows = body.data?.queryJob ?? [];
  return sortJobs(rows.map(rowFromGraphql).filter((row): row is Job => row !== null));
}

async function getJobGraphql(id: string): Promise<Job | null | undefined> {
  const body = await dgraphGraphql<{ getJob: Record<string, unknown> | null }>(
    `query ($id: String!) { getJob(id: $id) { ${JOB_FIELDS} } }`,
    { id },
  );
  const err = graphqlErrorMessage(body);
  if (err) {
    if (/Cannot query field|type.*Job|Unknown type/i.test(err)) return undefined;
    throw new Error(err);
  }
  const raw = body.data?.getJob;
  if (!raw) return null;
  return rowFromGraphql(raw);
}

async function upsertJobGraphql(job: Job): Promise<Job | null> {
  const body = await dgraphGraphql<{ addJob?: { job: Record<string, unknown>[] }; updateJob?: { job: Record<string, unknown>[] } }>(
    `mutation ($id: String!, $input: AddJobInput!) {
      addJob(input: [$input], upsert: true) {
        job { ${JOB_FIELDS} }
      }
    }`,
    {
      id: job.id,
      input: {
        id: job.id,
        title: job.title,
        jdUrl: job.jdUrl,
        contact: job.contact,
        location: job.location,
        employmentType: job.employmentType || null,
        notes: job.notes,
        status: job.status,
        requiredFields: job.requiredFields,
        updatedAt: job.updatedAt,
      },
    },
  );
  const err = graphqlErrorMessage(body);
  if (err) {
    // Fallback: update if add upsert unsupported
    if (/upsert|AddJobInput|Unknown type|Cannot query field/i.test(err)) {
      const update = await dgraphGraphql<{ updateJob: { job: Record<string, unknown>[] } }>(
        `mutation ($id: String!, $set: JobPatch!) {
          updateJob(input: { filter: { id: { eq: $id } }, set: $set }) {
            job { ${JOB_FIELDS} }
          }
        }`,
        {
          id: job.id,
          set: {
            title: job.title,
            jdUrl: job.jdUrl,
            contact: job.contact,
            location: job.location,
            employmentType: job.employmentType || null,
            notes: job.notes,
            status: job.status,
            requiredFields: job.requiredFields,
            updatedAt: job.updatedAt,
          },
        },
      );
      const updateErr = graphqlErrorMessage(update);
      if (updateErr) {
        if (/Unknown type|Cannot query field/i.test(updateErr)) return null;
        // try add without upsert
        const add = await dgraphGraphql<{ addJob: { job: Record<string, unknown>[] } }>(
          `mutation ($input: [AddJobInput!]!) {
            addJob(input: $input) { job { ${JOB_FIELDS} } }
          }`,
          {
            input: [{
              id: job.id,
              title: job.title,
              jdUrl: job.jdUrl,
              contact: job.contact,
              location: job.location,
              employmentType: job.employmentType || null,
              notes: job.notes,
              status: job.status,
              requiredFields: job.requiredFields,
              updatedAt: job.updatedAt,
            }],
          },
        );
        const addErr = graphqlErrorMessage(add);
        if (addErr) {
          if (/Unknown type|Cannot query field/i.test(addErr)) return null;
          throw new Error(addErr);
        }
        const added = add.data?.addJob?.job?.[0];
        return added ? rowFromGraphql(added) : job;
      }
      const updated = update.data?.updateJob?.job?.[0];
      return updated ? rowFromGraphql(updated) : job;
    }
    throw new Error(err);
  }
  const saved = body.data?.addJob?.job?.[0];
  return saved ? rowFromGraphql(saved) : job;
}

async function deleteJobGraphql(id: string): Promise<boolean | null> {
  const body = await dgraphGraphql<{ deleteJob: { msg: string; numUids: number } }>(
    `mutation ($id: String!) {
      deleteJob(filter: { id: { eq: $id } }) { msg numUids }
    }`,
    { id },
  );
  const err = graphqlErrorMessage(body);
  if (err) {
    if (/Unknown type|Cannot query field/i.test(err)) return null;
    throw new Error(err);
  }
  return (body.data?.deleteJob?.numUids ?? 0) > 0;
}

async function migrateDiskToGraphqlIfEmpty(): Promise<void> {
  if (!dgraphConfigured()) return;
  const existing = await listJobsGraphql();
  if (existing === null) return;
  if (existing.length > 0) return;
  const disk = readDisk();
  if (!disk.length) return;
  for (const job of disk) {
    await upsertJobGraphql(job);
  }
}

export async function listJobs(): Promise<Job[]> {
  if (dgraphConfigured()) {
    try {
      await migrateDiskToGraphqlIfEmpty();
      const rows = await listJobsGraphql();
      if (rows) return rows;
    } catch (error) {
      console.error(JSON.stringify({ type: "jobs.graphql_list_failed", error: String(error) }));
    }
  }
  return sortJobs(readDisk());
}

export async function getJob(id: string): Promise<Job | null> {
  if (dgraphConfigured()) {
    try {
      const row = await getJobGraphql(id);
      if (row !== undefined) return row;
    } catch (error) {
      console.error(JSON.stringify({ type: "jobs.graphql_get_failed", error: String(error) }));
    }
  }
  return readDisk().find((job) => job.id === id) ?? null;
}

export async function createJob(input: JobInput): Promise<Job | null> {
  const fields = normalize(input, "open");
  if (!fields) return null;
  const row: Job = {
    id: randomUUID(),
    ...fields,
    updatedAt: new Date().toISOString(),
  };
  if (dgraphConfigured()) {
    try {
      const saved = await upsertJobGraphql(row);
      if (saved) return saved;
    } catch (error) {
      console.error(JSON.stringify({ type: "jobs.graphql_create_failed", error: String(error) }));
    }
  }
  const all = readDisk();
  all.push(row);
  writeDisk(all);
  return row;
}

export async function updateJob(
  id: string,
  patch: Partial<JobInput>,
): Promise<Job | null> {
  const current = await getJob(id);
  if (!current) return null;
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
  if (dgraphConfigured()) {
    try {
      const saved = await upsertJobGraphql(next);
      if (saved) return saved;
    } catch (error) {
      console.error(JSON.stringify({ type: "jobs.graphql_update_failed", error: String(error) }));
    }
  }
  const all = readDisk();
  const index = all.findIndex((row) => row.id === id);
  if (index < 0) {
    all.push(next);
  } else {
    all[index] = next;
  }
  writeDisk(all);
  return next;
}

export async function markJobFilled(id: string): Promise<Job | null> {
  return updateJob(id, { status: "filled" });
}

export async function deleteJob(id: string): Promise<boolean> {
  if (dgraphConfigured()) {
    try {
      const deleted = await deleteJobGraphql(id);
      if (deleted !== null) {
        const all = readDisk().filter((row) => row.id !== id);
        writeDisk(all);
        return deleted;
      }
    } catch (error) {
      console.error(JSON.stringify({ type: "jobs.graphql_delete_failed", error: String(error) }));
    }
  }
  const all = readDisk();
  const next = all.filter((row) => row.id !== id);
  if (next.length === all.length) return false;
  writeDisk(next);
  return true;
}
