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
  updatedAt: string;
};

export function isJob(value: unknown): value is Job {
  if (!value || typeof value !== "object") return false;
  const row = value as Job;
  return (
    typeof row.id === "string"
    && typeof row.title === "string"
    && typeof row.jdUrl === "string"
    && typeof row.contact === "string"
    && typeof row.location === "string"
    && typeof row.employmentType === "string"
    && typeof row.notes === "string"
    && typeof row.updatedAt === "string"
  );
}

export function sortJobs(jobs: Job[]): Job[] {
  return [...jobs].sort((a, b) => {
    const byTitle = a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
    if (byTitle !== 0) return byTitle;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}
