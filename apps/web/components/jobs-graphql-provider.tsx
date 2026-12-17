"use client";

import { useEffect } from "react";
import { Provider, useSetAtom, useAtom } from "jotai";
import {
  activeCandidateIdAtom,
  activeJobAtom,
  activeJobIdAtom,
  fichaCandidateAtom,
  jobsListAtom,
  subscribeActiveCandidate,
  subscribeActiveJob,
  subscribeJobsList,
} from "@/lib/jobs-atoms";

function JobsSubscriptions() {
  const setJobs = useSetAtom(jobsListAtom);
  const setActiveJob = useSetAtom(activeJobAtom);
  const setFichaCandidate = useSetAtom(fichaCandidateAtom);
  const [jobId] = useAtom(activeJobIdAtom);
  const [candidateId] = useAtom(activeCandidateIdAtom);

  useEffect(() => subscribeJobsList(setJobs), [setJobs]);

  useEffect(() => {
    if (!jobId) {
      setActiveJob(null);
      return;
    }
    return subscribeActiveJob(jobId, setActiveJob);
  }, [jobId, setActiveJob]);

  useEffect(() => {
    if (!candidateId) {
      setFichaCandidate(null);
      return;
    }
    return subscribeActiveCandidate(candidateId, setFichaCandidate);
  }, [candidateId, setFichaCandidate]);

  return null;
}

export function JobsGraphqlProvider({ children }: { children: React.ReactNode }) {
  return (
    <Provider>
      <JobsSubscriptions />
      {children}
    </Provider>
  );
}
