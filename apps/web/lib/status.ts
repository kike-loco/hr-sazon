import type { Status } from "@sazon/screening";
import { STATUSES } from "@sazon/screening";
import type { KanbanBoardCircleColor } from "@/components/kanban";

export type StatusColumn = {
  id: Status;
  /** Pipeline stage title — English source; UI should prefer i18n. */
  label: string;
  /** Short alias note (Intake, Won, Lost). */
  subtitle?: string;
  /** Longer description for tooltips / ficha. */
  description: string;
  color: KanbanBoardCircleColor;
};

/** Terminal routes — share one board column; still distinct statuses. */
export const OUTCOME_STATUS_IDS = ["hired", "rejected", "on_hold"] as const;
export type OutcomeStatus = (typeof OUTCOME_STATUS_IDS)[number];

/** Pipeline stages with representative colors shared by board, chips, and ficha. */
export const STATUS_COLUMNS: StatusColumn[] = [
  {
    id: "sourcing",
    label: "Sourcing",
    subtitle: "Intake",
    description: "Candidates identified, not yet contacted.",
    color: "gray",
  },
  {
    id: "contacted",
    label: "Contacted",
    description: "First contact made; waiting for a reply.",
    color: "cyan",
  },
  {
    id: "interested",
    label: "Interested",
    description: "Candidate interested and willing to continue.",
    color: "green",
  },
  {
    id: "screening",
    label: "Screening",
    description: "Review of CV, experience, salary expectations, and requirements.",
    color: "yellow",
  },
  {
    id: "hr_interview",
    label: "HR Interview",
    description: "Initial interview with Talent Acquisition / HR.",
    color: "blue",
  },
  {
    id: "technical_interview",
    label: "Technical Interview",
    description: "Technical evaluation, tests, or interviews with Engineering.",
    color: "indigo",
  },
  {
    id: "hiring_manager",
    label: "Hiring Manager",
    description: "Interview with the team lead or manager.",
    color: "violet",
  },
  {
    id: "final_interview",
    label: "Final Interview",
    description: "Final interview round and decision.",
    color: "purple",
  },
  {
    id: "offer",
    label: "Offer",
    description: "Offer sent; negotiating terms.",
    color: "pink",
  },
  {
    id: "hired",
    label: "Hired",
    subtitle: "Won",
    description: "Offer accepted and hiring completed.",
    color: "primary",
  },
  {
    id: "rejected",
    label: "Rejected / Disqualified",
    subtitle: "Lost",
    description: "Candidate rejected by HR, interviewer, or self-withdrawal.",
    color: "red",
  },
  {
    id: "on_hold",
    label: "On Hold",
    description: "Process paused due to availability, budget, or internal decision.",
    color: "gray",
  },
];

export type BoardColumn =
  | {
      kind: "stage";
      id: Status;
      label: string;
      subtitle?: string;
      description: string;
      color: KanbanBoardCircleColor;
      statuses: readonly [Status];
    }
  | {
      kind: "outcomes";
      id: "outcomes";
      label: string;
      subtitle?: string;
      description: string;
      color: KanbanBoardCircleColor;
      statuses: readonly OutcomeStatus[];
    };

const stageColumns: BoardColumn[] = STATUS_COLUMNS.filter(
  (column) => !(OUTCOME_STATUS_IDS as readonly string[]).includes(column.id),
).map((column) => ({
  kind: "stage" as const,
  id: column.id,
  label: column.label,
  subtitle: column.subtitle,
  description: column.description,
  color: column.color,
  statuses: [column.id] as const,
}));

/** Kanban layout: active pipeline stages + one combined Routes / outcomes column. */
export const BOARD_COLUMNS: BoardColumn[] = [
  ...stageColumns,
  {
    kind: "outcomes",
    id: "outcomes",
    label: "Routes",
    subtitle: "Close",
    description:
      "Terminal outcomes: hired, rejected, or on hold. Drop onto a sub-route.",
    color: "primary",
    statuses: OUTCOME_STATUS_IDS,
  },
];

export const STATUS_IDS: readonly Status[] = STATUSES;

export function isOutcomeStatus(status: Status): status is OutcomeStatus {
  return (OUTCOME_STATUS_IDS as readonly string[]).includes(status);
}

export function statusColumn(status: Status): StatusColumn | undefined {
  return STATUS_COLUMNS.find((column) => column.id === status);
}

export function statusLabel(status: Status): string {
  return statusColumn(status)?.label ?? status;
}

export function statusDescription(status: Status): string {
  return statusColumn(status)?.description ?? status;
}

/** Statuses that require a manual reason when moved into from the board/ficha. */
export function requiresDiscardReason(status: Status): boolean {
  return status === "rejected";
}

/**
 * From interested onward (active pipeline), a candidate must have a jobId.
 * Early intake (sourcing/contacted) and terminal routes (rejected/on_hold) do not.
 */
const JOB_REQUIRED_STATUSES: ReadonlySet<Status> = new Set([
  "interested",
  "screening",
  "hr_interview",
  "technical_interview",
  "hiring_manager",
  "final_interview",
  "offer",
  "hired",
]);

export function statusRequiresJob(status: Status): boolean {
  return JOB_REQUIRED_STATUSES.has(status);
}

export function candidateHasJob(candidate: { jobId?: string }): boolean {
  return Boolean(candidate.jobId?.trim());
}

type StatusMessages = {
  (key: string): string;
  has: (key: string) => boolean;
};

/** Resolve localized label/subtitle/description for a pipeline status or outcomes column. */
export function localizeStatusColumn(
  t: StatusMessages,
  id: Status | "outcomes",
  fallback: Pick<StatusColumn, "label" | "subtitle" | "description">,
): Pick<StatusColumn, "label" | "subtitle" | "description"> {
  const base = `status.${id}`;
  return {
    label: t.has(`${base}.label`) ? t(`${base}.label`) : fallback.label,
    subtitle: t.has(`${base}.subtitle`)
      ? t(`${base}.subtitle`)
      : fallback.subtitle,
    description: t.has(`${base}.description`)
      ? t(`${base}.description`)
      : fallback.description,
  };
}
