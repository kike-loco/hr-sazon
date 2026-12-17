"use client";

import { atom } from "jotai";
import {
  GetJobDocument,
  SubscribeCandidateDocument,
  SubscribeJobDocument,
  SubscribeJobsDocument,
  UpdateJobRequiredFieldsDocument,
  type GetJobQuery,
  type SubscribeCandidateQuery,
  type SubscribeJobQuery,
  type SubscribeJobsQuery,
} from "@/graphql/generated/graphql";
import { openGraphqlSubscription, graphqlRequest } from "@/lib/graphql-client";
import { hydrateJob, type Job, type ScreeningFieldId } from "@/lib/jobs";

/** Selection atoms — they decide which subscription documents run. */
export const activeJobIdAtom = atom<string | null>(null);
export const activeCandidateIdAtom = atom<string | null>(null);

export const jobsListAtom = atom<Job[]>([]);
export const activeJobAtom = atom<Job | null>(null);
export const fichaCandidateAtom = atom<SubscribeCandidateQuery["getCandidate"] | null>(null);

function mapJobs(rows: SubscribeJobsQuery["queryJob"] | null | undefined): Job[] {
  if (!rows) return [];
  return rows
    .map((row) => hydrateJob(row))
    .filter((row): row is Job => row !== null);
}

function mapJob(row: SubscribeJobQuery["getJob"] | GetJobQuery["getJob"]): Job | null {
  return row ? hydrateJob(row) : null;
}

/** Start the jobs-list subscription. Caller must unsubscribe. */
export function subscribeJobsList(onJobs: (jobs: Job[]) => void): () => void {
  return openGraphqlSubscription(SubscribeJobsDocument, undefined, (payload) => {
    if (payload.errors?.length) return;
    onJobs(mapJobs(payload.data?.queryJob));
  });
}

/** Start a single-job subscription driven by job id. */
export function subscribeActiveJob(
  jobId: string,
  onJob: (job: Job | null) => void,
): () => void {
  return openGraphqlSubscription(SubscribeJobDocument, { id: jobId }, (payload) => {
    if (payload.errors?.length) return;
    onJob(mapJob(payload.data?.getJob ?? null));
  });
}

/** Ficha candidate subscription — payload bridge while Candidate stays JSON-backed. */
export function subscribeActiveCandidate(
  candidateId: string,
  onCandidate: (row: SubscribeCandidateQuery["getCandidate"] | null) => void,
): () => void {
  return openGraphqlSubscription(SubscribeCandidateDocument, { id: candidateId }, (payload) => {
    if (payload.errors?.length) return;
    onCandidate(payload.data?.getCandidate ?? null);
  });
}

export const jobRequiredFieldsAtom = atom((get) => {
  const job = get(activeJobAtom);
  return job?.requiredFields ?? [];
});

export async function saveJobRequiredFields(
  jobId: string,
  requiredFields: ScreeningFieldId[],
): Promise<{ ok: true; job: Job } | { ok: false; error: string }> {
  const updatedAt = new Date().toISOString();
  const result = await graphqlRequest(UpdateJobRequiredFieldsDocument, {
    id: jobId,
    requiredFields,
    updatedAt,
  });
  if (result.errors?.length) {
    return { ok: false, error: result.errors[0]?.message ?? "save" };
  }
  const refreshed = await graphqlRequest(GetJobDocument, { id: jobId });
  const job = mapJob(refreshed.data?.getJob ?? null);
  if (!job) {
    // REST fallback when GraphQL schema is mid-migrate
    const response = await fetch(`/api/jobs/${jobId}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ requiredFields }),
    });
    if (!response.ok) return { ok: false, error: "save" };
    const body = (await response.json()) as { job: Job };
    return { ok: true, job: body.job };
  }
  return { ok: true, job };
}
