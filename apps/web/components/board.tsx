"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type MutableRefObject,
  type SyntheticEvent,
} from "react";
import { useTranslations } from "next-intl";
import {
  GENDER_OPTIONS,
  isGenderOption,
  isSalaryCurrency,
  LOCKED_REQUIRED_FIELDS,
  normalizeRequiredFields,
  SCREENING_FIELD_IDS,
  type ScreeningFieldId,
  type Candidate,
  type GenderOption,
  type SalaryCurrency,
  type Status,
} from "@sazon/screening";
import { useAtomValue, useSetAtom } from "jotai";
import { effectiveRequiredFields } from "@/lib/job-requirements";
import {
  activeCandidateIdAtom,
  activeJobAtom,
  activeJobIdAtom,
  jobsListAtom,
} from "@/lib/jobs-atoms";
import { trackEvent } from "@/lib/logrocket-client";
import { SALARY_CURRENCY_OPTIONS } from "@/lib/salary-currency";

const PRONOUN_SUGGESTIONS = ["ella", "él", "elle", "she/her", "he/him", "they/them"] as const;
import {
  KanbanBoard,
  KanbanBoardCard,
  KanbanBoardCardDescription,
  KanbanBoardCardTitle,
  KanbanBoardColumn,
  KanbanBoardColumnHeader,
  KanbanBoardColumnList,
  KanbanBoardColumnListItem,
  KanbanBoardColumnTitle,
  KanbanBoardExtraMargin,
  KanbanBoardProvider,
  KanbanColorCircle,
  kanbanBoardColumnClassNames,
  type KanbanBoardDropDirection,
} from "@/components/kanban";
import { CandidateAvatar } from "@/components/candidate-avatar";
import { StatusChip } from "@/components/status-chip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { PhoneCountryField } from "@/components/phone-country-field";
import { RecruiterChat } from "@/components/recruiter-chat";
import { Stage } from "@/components/stage";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { JobCombobox } from "@/components/job-combobox";
import { celebrateHire } from "@/lib/confetti-hire";
import { announceWaReady, fetchWaReady, WA_READY_EVENT } from "@/lib/wa-ready";
import { hydrateJobs, type Job } from "@/lib/jobs";
import {
  BOARD_COLUMNS,
  candidateHasJob,
  isOutcomeStatus,
  requiresDiscardReason,
  statusColumn,
  statusRequiresJob,
  type BoardColumn as BoardColumnDef,
} from "@/lib/status";
import { cn } from "@/lib/utils";
import { useScrollFades } from "@/hooks/use-scroll-fades";
import { useStatusCopy } from "@/hooks/use-status-copy";
import { DownloadIcon, IdCardIcon, PhoneIcon, PlusIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { sileo } from "sileo";
import { googleSignIn } from "@/lib/firebase";

const CV_ACCEPT = ".pdf,.doc,.docx,.rtf,.txt,.odt,application/pdf";
const CV_MAX_BYTES = 10 * 1024 * 1024;
const CALL_DURATIONS = [15, 30, 45, 60] as const;

function defaultCallLocalValue(): string {
  const date = new Date();
  date.setSeconds(0, 0);
  date.setMinutes(0);
  date.setHours(date.getHours() + 1);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const boardColumns = BOARD_COLUMNS;

type CandidateWithCv = Candidate & {
  cvUrl?: string | null;
  profile: Candidate["profile"] & {
    cvUrl?: string | null;
    documentUrl?: string | null;
  };
};

function resolveCvUrl(candidate: Candidate): string | undefined {
  const item = candidate as CandidateWithCv;
  const url = item.cvUrl ?? item.profile.cvUrl ?? item.profile.documentUrl;
  return typeof url === "string" && url.trim() ? url.trim() : undefined;
}

type Phase = "loading" | "error" | "ready";

type CardPayload = {
  id: string;
  status: Status;
};

function labelOf(candidate: Candidate, unnamed: string): string {
  return candidate.profile.fullName || candidate.phone || unnamed;
}

function FichaBody({
  detail,
  unnamed,
  statusLabel,
  statusTitle,
  cvLabel,
  cvDownload,
  cvNotReady,
  cvDropHint,
  cvDropActive,
  cvReplace,
  cvUploading,
  jobs,
  jobLabel,
  jobNone,
  jobSearch,
  jobEmpty,
  jobUnavailable,
  jobFieldsLabel,
  jobFieldsHint,
  jobFieldLabel,
  jobFieldLocked,
  jobFieldRequired,
  jobFieldOptional,
  jobFieldsEdit,
  jobFieldsSave,
  jobFieldsCancel,
  jobFieldsTitle,
  firstNameLabel,
  lastNameLabel,
  pronounsLabel,
  pronounsPlaceholder,
  genderLabel,
  genderNone,
  genderOptionLabel,
  salaryLabel,
  salaryPlaceholder,
  currencyLabel,
  notesLabel,
  notesPlaceholder,
  jobBusy,
  profileBusy,
  cvBusy,
  onAssignJob,
  onSaveJobFields,
  onSaveProfile,
  onUploadCv,
  saveProfileRef,
}: {
  detail: Candidate;
  unnamed: string;
  statusLabel: string;
  statusTitle: string;
  cvLabel: string;
  cvDownload: string;
  cvNotReady: string;
  cvDropHint: string;
  cvDropActive: string;
  cvReplace: string;
  cvUploading: string;
  jobs: Job[];
  jobLabel: string;
  jobNone: string;
  jobSearch: string;
  jobEmpty: string;
  jobUnavailable: string;
  jobFieldsLabel: string;
  jobFieldsHint: string;
  jobFieldLabel: (field: ScreeningFieldId) => string;
  jobFieldLocked: string;
  jobFieldRequired: string;
  jobFieldOptional: string;
  jobFieldsEdit: string;
  jobFieldsSave: string;
  jobFieldsCancel: string;
  jobFieldsTitle: string;
  firstNameLabel: string;
  lastNameLabel: string;
  pronounsLabel: string;
  pronounsPlaceholder: string;
  genderLabel: string;
  genderNone: string;
  genderOptionLabel: (value: GenderOption) => string;
  salaryLabel: string;
  salaryPlaceholder: string;
  currencyLabel: string;
  notesLabel: string;
  notesPlaceholder: string;
  jobBusy: boolean;
  profileBusy: boolean;
  cvBusy: boolean;
  onAssignJob: (jobId: string) => void;
  onSaveJobFields: (fields: ScreeningFieldId[]) => Promise<boolean>;
  onSaveProfile: (fields: {
    firstName: string;
    lastName: string;
    pronouns: string;
    gender: string;
    notes: string;
    salaryExpectation: string;
    salaryCurrency: SalaryCurrency;
  }) => void;
  onUploadCv: (file: File) => void;
  /** Footer Save lives outside the form (dialog portal); call this instead of form= submit. */
  saveProfileRef: MutableRefObject<(() => void) | null>;
}) {
  const cvUrl = resolveCvUrl(detail);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const partsFromName = (() => {
    if (detail.profile.firstName || detail.profile.lastName) {
      return {
        firstName: detail.profile.firstName ?? "",
        lastName: detail.profile.lastName ?? "",
      };
    }
    const full = detail.profile.fullName?.trim() ?? "";
    if (!full) return { firstName: "", lastName: "" };
    const bits = full.split(/\s+/);
    return { firstName: bits[0] ?? "", lastName: bits.slice(1).join(" ") };
  })();
  const [firstName, setFirstName] = useState(partsFromName.firstName);
  const [lastName, setLastName] = useState(partsFromName.lastName);
  const [pronouns, setPronouns] = useState(detail.profile.pronouns ?? "");
  const [gender, setGender] = useState(detail.profile.gender ?? "");
  const [notes, setNotes] = useState(detail.profile.notes ?? "");
  const [salary, setSalary] = useState(
    detail.profile.salaryExpectation !== undefined
      ? String(detail.profile.salaryExpectation)
      : "",
  );
  const [currency, setCurrency] = useState<SalaryCurrency>(
    isSalaryCurrency(detail.profile.salaryCurrency) ? detail.profile.salaryCurrency : "USD",
  );
  const linkedJob = jobs.find((job) => job.id === detail.jobId);
  const [jobRequiredFields, setJobRequiredFields] = useState<ScreeningFieldId[]>(
    effectiveRequiredFields(detail.requiredFields, linkedJob?.requiredFields),
  );
  const [jobFieldsOpen, setJobFieldsOpen] = useState(false);
  const [jobFieldsDraft, setJobFieldsDraft] = useState<ScreeningFieldId[]>(jobRequiredFields);
  const [jobFieldsSaving, setJobFieldsSaving] = useState(false);

  useEffect(() => {
    const nextParts = (() => {
      if (detail.profile.firstName || detail.profile.lastName) {
        return {
          firstName: detail.profile.firstName ?? "",
          lastName: detail.profile.lastName ?? "",
        };
      }
      const full = detail.profile.fullName?.trim() ?? "";
      if (!full) return { firstName: "", lastName: "" };
      const bits = full.split(/\s+/);
      return { firstName: bits[0] ?? "", lastName: bits.slice(1).join(" ") };
    })();
    setFirstName(nextParts.firstName);
    setLastName(nextParts.lastName);
    setPronouns(detail.profile.pronouns ?? "");
    setGender(detail.profile.gender ?? "");
    setNotes(detail.profile.notes ?? "");
    setSalary(
      detail.profile.salaryExpectation !== undefined
        ? String(detail.profile.salaryExpectation)
        : "",
    );
    setCurrency(
      isSalaryCurrency(detail.profile.salaryCurrency) ? detail.profile.salaryCurrency : "USD",
    );
    const job = jobs.find((item) => item.id === detail.jobId);
    const nextRequired = effectiveRequiredFields(detail.requiredFields, job?.requiredFields);
    setJobRequiredFields(nextRequired);
    setJobFieldsDraft(nextRequired);
  }, [detail.id, detail.jobId, detail.profile, detail.requiredFields, jobs]);

  function toggleJobDraft(field: ScreeningFieldId, checked: boolean) {
    if ((LOCKED_REQUIRED_FIELDS as readonly string[]).includes(field)) return;
    setJobFieldsDraft((current) =>
      normalizeRequiredFields(
        checked ? [...current, field] : current.filter((id) => id !== field),
      ),
    );
  }

  function openJobFields() {
    setJobFieldsDraft(jobRequiredFields);
    setJobFieldsOpen(true);
  }

  async function submitJobFields() {
    setJobFieldsSaving(true);
    try {
      const ok = await onSaveJobFields(jobFieldsDraft);
      if (ok) {
        setJobRequiredFields(jobFieldsDraft);
        setJobFieldsOpen(false);
      }
    } finally {
      setJobFieldsSaving(false);
    }
  }

  function submitProfile() {
    onSaveProfile({
      firstName,
      lastName,
      pronouns,
      gender,
      notes,
      salaryExpectation: salary,
      salaryCurrency: currency,
    });
  }

  function onSubmitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitProfile();
  }

  useEffect(() => {
    saveProfileRef.current = submitProfile;
    return () => {
      saveProfileRef.current = null;
    };
  });

  const displayName = [firstName, lastName].filter(Boolean).join(" ") || labelOf(detail, unnamed);

  function pickFile(fileList: FileList | null) {
    const file = fileList?.[0];
    if (file) onUploadCv(file);
  }

  function onDragEnter(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!cvBusy) setDragOver(true);
  }

  function onDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!cvBusy) setDragOver(true);
  }

  function onDragLeave(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDragOver(false);
  }

  function onDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    setDragOver(false);
    if (cvBusy) return;
    pickFile(event.dataTransfer.files);
  }

  return (
    <>
      <div className="ficha-head">
        <CandidateAvatar
          id={detail.id}
          name={displayName}
          phone={detail.phone}
          gender={gender}
          size="lg"
          className="ficha-avatar"
        />
        <div className="ficha-head-copy">
          <h1>{displayName}</h1>
          <StatusChip
            status={detail.status}
            label={statusLabel}
            title={statusTitle}
          />
        </div>
      </div>
      <form
        id="ficha-profile-form"
        className="ficha-profile"
        data-form="ficha-profile"
        onSubmit={onSubmitProfile}
      >
        <div className="ficha-name-row">
          <label className="settings-field">
            <span>{firstNameLabel}</span>
            <Input
              name="firstName"
              autoComplete="given-name"
              data-field="ficha-first-name"
              value={firstName}
              disabled={profileBusy}
              onChange={(event) => setFirstName(event.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>{lastNameLabel}</span>
            <Input
              name="lastName"
              autoComplete="family-name"
              data-field="ficha-last-name"
              value={lastName}
              disabled={profileBusy}
              onChange={(event) => setLastName(event.target.value)}
            />
          </label>
        </div>
        <div className="ficha-name-row">
          <label className="settings-field">
            <span>{pronounsLabel}</span>
            <Input
              name="pronouns"
              list="ficha-pronoun-suggestions"
              autoComplete="off"
              spellCheck={false}
              placeholder={pronounsPlaceholder}
              data-field="ficha-pronouns"
              value={pronouns}
              disabled={profileBusy}
              onChange={(event) => setPronouns(event.target.value)}
            />
            <datalist id="ficha-pronoun-suggestions">
              {PRONOUN_SUGGESTIONS.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </label>
          <label className="settings-field">
            <span>{genderLabel}</span>
            <select
              name="gender"
              data-field="ficha-gender"
              value={gender}
              disabled={profileBusy}
              onChange={(event) => setGender(event.target.value)}
            >
              <option value="">{genderNone}</option>
              {GENDER_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {genderOptionLabel(option)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="ficha-salary-row">
          <label className="settings-field ficha-salary-amount">
            <span>{salaryLabel}</span>
            <Input
              name="salaryExpectation"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder={salaryPlaceholder}
              data-field="ficha-salary"
              value={salary}
              disabled={profileBusy}
              onChange={(event) => setSalary(event.target.value)}
            />
          </label>
          <label className="settings-field ficha-salary-currency">
            <span>{currencyLabel}</span>
            <select
              name="salaryCurrency"
              data-field="ficha-currency"
              value={currency}
              disabled={profileBusy}
              onChange={(event) => {
                const next = event.target.value;
                if (isSalaryCurrency(next)) setCurrency(next);
              }}
            >
              {SALARY_CURRENCY_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.flag} {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="settings-field">
          <span>{notesLabel}</span>
          <Textarea
            name="notes"
            rows={3}
            spellCheck
            placeholder={notesPlaceholder}
            data-field="ficha-notes"
            value={notes}
            disabled={profileBusy}
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>
      </form>
      <div className="settings-field ficha-job">
        <span>{jobLabel}</span>
        <div className="ficha-job-picker-row">
          <JobCombobox
            jobs={jobs}
            value={detail.jobId ?? ""}
            disabled={jobBusy}
            noneLabel={jobNone}
            searchPlaceholder={jobSearch}
            emptyLabel={jobEmpty}
            unavailableHint={jobUnavailable}
            data-field="candidate-job"
            onChange={onAssignJob}
          />
          <Button
            type="button"
            variant="outline"
            data-action="edit-job-requireds"
            disabled={!detail.jobId || jobBusy}
            onClick={openJobFields}
          >
            {jobFieldsEdit}
          </Button>
        </div>
      </div>
      <Dialog open={jobFieldsOpen} onOpenChange={(open) => { if (!jobFieldsSaving) setJobFieldsOpen(open); }}>
        <DialogContent
          className="dialog dialog-job-fields sm:max-w-lg"
          data-dialog="job-required-fields"
          aria-describedby={undefined}
        >
          <DialogHeader>
            <DialogTitle>{jobFieldsTitle}</DialogTitle>
            <DialogDescription>{jobFieldsHint}</DialogDescription>
          </DialogHeader>
          <div className="ficha-job-fields" data-field="candidate-job-fields">
            <p className="ficha-job-fields-label">{jobFieldsLabel}</p>
            <div className="jobs-required-grid">
              {SCREENING_FIELD_IDS.map((field) => {
                const locked = (LOCKED_REQUIRED_FIELDS as readonly string[]).includes(field);
                const checked = jobFieldsDraft.includes(field);
                return (
                  <label
                    key={field}
                    className="jobs-chip"
                    data-locked={locked ? "true" : "false"}
                    data-on={checked ? "true" : "false"}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={locked || jobFieldsSaving}
                      data-required-field={field}
                      onChange={(event) => toggleJobDraft(field, event.target.checked)}
                    />
                    <span>{jobFieldLabel(field)}</span>
                    <em>{locked ? jobFieldLocked : checked ? jobFieldRequired : jobFieldOptional}</em>
                  </label>
                );
              })}
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              data-action="cancel-job-requireds"
              disabled={jobFieldsSaving}
              onClick={() => setJobFieldsOpen(false)}
            >
              {jobFieldsCancel}
            </Button>
            <Button
              type="button"
              data-action="save-job-requireds"
              disabled={jobFieldsSaving || !detail.jobId}
              onClick={() => void submitJobFields()}
            >
              {jobFieldsSave}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <section className="ficha-cv settings-field" aria-label={cvLabel}>
        <span>{cvLabel}</span>
        {cvUrl ? (
          <div className="ficha-cv-actions">
            <Button type="button" variant="outline" asChild>
              <a href={`/api/candidates/${detail.id}/cv`} download data-action="download-cv">
                <DownloadIcon aria-hidden="true" />
                {cvDownload}
              </a>
            </Button>
          </div>
        ) : (
          <p className="ficha-cv-empty">{cvNotReady}</p>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept={CV_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          data-field="ficha-cv-file"
          onChange={(event) => {
            pickFile(event.target.files);
            event.target.value = "";
          }}
        />
        <button
          type="button"
          className="ficha-cv-drop"
          data-action="upload-cv"
          data-active={dragOver ? "true" : "false"}
          disabled={cvBusy}
          aria-busy={cvBusy}
          onClick={() => fileInputRef.current?.click()}
          onDragEnter={onDragEnter}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          <UploadIcon className="ficha-cv-drop-icon size-5" aria-hidden="true" />
          <p className="ficha-cv-drop-label">
            {cvBusy ? cvUploading : dragOver ? cvDropActive : cvUrl ? cvReplace : cvDropHint}
          </p>
        </button>
      </section>
    </>
  );
}

export function Board() {
  const t = useTranslations();
  const statusCopy = useStatusCopy();
  const unnamed = t("common.unnamed");
  const loadError = t("candidates.loadError");
  const [phase, setPhase] = useState<Phase>("loading");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatPresent, setChatPresent] = useState(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [fichaId, setFichaId] = useState<string | null>(null);
  const [callId, setCallId] = useState<string | null>(null);
  const [callPhase, setCallPhase] = useState<"checking" | "ready" | "auth" | "saving" | "done" | "error">("checking");
  const [callStart, setCallStart] = useState(defaultCallLocalValue);
  const [callDuration, setCallDuration] = useState<(typeof CALL_DURATIONS)[number]>(30);
  const [callNote, setCallNote] = useState("");
  const [detail, setDetail] = useState<Candidate | null>(null);
  const [detailPhase, setDetailPhase] = useState<Phase>("ready");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitePhase, setInvitePhase] = useState<"idle" | "loading" | "sent" | "pending" | "error">("idle");
  const [createOpen, setCreateOpen] = useState(false);
  const [createPhase, setCreatePhase] = useState<"idle" | "loading" | "error">("idle");
  const [discardOpen, setDiscardOpen] = useState(false);
  const [loadingNote, setLoadingNote] = useState("");
  const [waReady, setWaReady] = useState<boolean | null>(
    process.env.NEXT_PUBLIC_ALLOW_WA_SIMULATE === "1" ? true : null,
  );
  const [jobs, setJobs] = useState<Job[]>([]);
  const subscribedJobs = useAtomValue(jobsListAtom);
  const activeJob = useAtomValue(activeJobAtom);
  const setActiveJobId = useSetAtom(activeJobIdAtom);
  const setActiveCandidateId = useSetAtom(activeCandidateIdAtom);
  const [jobBusy, setJobBusy] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [cvBusy, setCvBusy] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const pending = useRef<{ id: string; status: Status } | null>(null);
  const dragging = useRef(false);
  const dragUntil = useRef(0);
  const boardScrollRef = useRef<HTMLDivElement | null>(null);
  const fichaScrollRef = useRef<HTMLDivElement | null>(null);
  const fichaSaveProfileRef = useRef<(() => void) | null>(null);
  const boardFades = useScrollFades(boardScrollRef, phase === "ready");
  const fichaFades = useScrollFades(fichaScrollRef, Boolean(fichaId) && detailPhase === "ready");
  const markWaLinked = useCallback(() => {
    setWaReady(true);
    announceWaReady();
  }, []);

  const loadJobs = useCallback(async () => {
    try {
      const response = await fetch("/api/jobs");
      if (!response.ok) return;
      const body = (await response.json()) as { jobs?: unknown };
      setJobs(hydrateJobs(body.jobs));
    } catch {
      /* keep prior list */
    }
  }, []);

  useEffect(() => {
    if (subscribedJobs.length > 0) setJobs(subscribedJobs);
  }, [subscribedJobs]);

  useEffect(() => {
    if (!activeJob) return;
    setJobs((items) => {
      const index = items.findIndex((job) => job.id === activeJob.id);
      if (index < 0) return [...items, activeJob];
      if (items[index] === activeJob) return items;
      const next = items.slice();
      next[index] = activeJob;
      return next;
    });
  }, [activeJob]);

  useEffect(() => {
    setActiveJobId(detail?.jobId ?? null);
  }, [detail?.jobId, setActiveJobId]);

  useEffect(() => {
    setActiveCandidateId(detail?.id ?? fichaId);
  }, [detail?.id, fichaId, setActiveCandidateId]);

  async function load() {
    try {
      const response = await fetch("/api/candidates");
      if (!response.ok) throw new Error("load");
      const body = (await response.json()) as { candidates: Candidate[] };
      setCandidates(body.candidates);
      setPhase("ready");
    } catch {
      setPhase((prev) => {
        if (prev !== "error") {
          queueMicrotask(() => sileo.error({ title: loadError }));
        }
        return "error";
      });
    }
  }

  useEffect(() => {
    function releaseDrag() {
      if (!dragging.current) return;
      dragging.current = false;
      dragUntil.current = Date.now() + 200;
      document.body.classList.remove("is-grabbing");
    }
    document.addEventListener("dragend", releaseDrag);
    document.addEventListener("drop", releaseDrag);
    document.addEventListener("mouseup", releaseDrag);
    return () => {
      document.removeEventListener("dragend", releaseDrag);
      document.removeEventListener("drop", releaseDrag);
      document.removeEventListener("mouseup", releaseDrag);
      document.body.classList.remove("is-grabbing");
    };
  }, []);

  useEffect(() => {
    if (phase !== "loading") {
      setLoadingNote("");
      return;
    }
    const timer = window.setTimeout(() => setLoadingNote(t("candidates.loadingBoard")), 100);
    return () => window.clearTimeout(timer);
  }, [phase, t]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initial = params.get("c");
    if (initial) {
      setChatId(initial);
      setChatOpen(true);
    }
    void load();
    void loadJobs();
    const timer = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(timer);
  }, [loadJobs]);

  useEffect(() => {
    let stop = false;
    async function checkWa() {
      const controller = new AbortController();
      const abortTimer = window.setTimeout(() => controller.abort(), 12_000);
      const ready = await fetchWaReady(controller.signal);
      window.clearTimeout(abortTimer);
      if (stop) return;
      setWaReady(ready);
      if (!ready) setChatOpen(true);
    }
    function onReady() {
      if (!stop) setWaReady(true);
    }
    void checkWa();
    const timer = window.setInterval(() => void checkWa(), 4000);
    window.addEventListener(WA_READY_EVENT, onReady);
    return () => {
      stop = true;
      window.clearInterval(timer);
      window.removeEventListener(WA_READY_EVENT, onReady);
    };
  }, []);

  useEffect(() => {
    if (!fichaId) {
      setDetail(null);
      setDetailPhase("ready");
      return;
    }
    setDetailPhase("loading");
    setDetail(null);
    let stop = false;
    void fetch(`/api/candidates/${fichaId}`).then(async (response) => {
      if (stop) return;
      if (!response.ok) {
        setDetailPhase("error");
        return;
      }
      const body = (await response.json()) as { candidate: Candidate };
      setDetail(body.candidate);
      setDetailPhase("ready");
    }).catch(() => {
      if (!stop) setDetailPhase("error");
    });
    return () => {
      stop = true;
    };
  }, [fichaId]);

  async function move(id: string, status: Status, manualReason?: string) {
    const current = candidates.find((item) => item.id === id);
    const response = await fetch(`/api/candidates/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status, manualReason }),
    });
    if (!response.ok) {
      let errorCode = "";
      try {
        const body = (await response.json()) as { error?: string };
        errorCode = body.error ?? "";
      } catch {
        /* ignore */
      }
      sileo.error({
        title:
          errorCode === "job"
            ? t("candidates.jobRequired")
            : errorCode === "required_fields"
              ? t("candidates.requiredFieldsBlocked")
              : t("candidates.moveFailed"),
      });
      await load();
      if (fichaId === id) {
        const refreshed = await fetch(`/api/candidates/${id}`);
        if (refreshed.ok) {
          const body = (await refreshed.json()) as { candidate: Candidate };
          setDetail(body.candidate);
        }
      }
      return;
    }
    const column = statusCopy(status).label;
    if (current) {
      trackEvent("candidate_status_changed", {
        id,
        from: current.status,
        to: status,
      });
    }
    sileo.success({
      title: t("candidates.movedTo", {
        name: current ? labelOf(current, unnamed) : t("candidates.fichaFallback"),
        column,
      }),
    });
    if (status === "hired") {
      celebrateHire();
      void loadJobs();
    }
    await load();
    if (fichaId === id) {
      const refreshed = await fetch(`/api/candidates/${id}`);
      if (refreshed.ok) {
        const body = (await refreshed.json()) as { candidate: Candidate };
        setDetail(body.candidate);
      }
    }
  }

  function requestMove(id: string, status: Status) {
    const current =
      candidates.find((item) => item.id === id)
      ?? (detail?.id === id ? detail : undefined);
    if (!current || current.status === status) return;
    if (statusRequiresJob(status) && !candidateHasJob(current)) {
      sileo.error({ title: t("candidates.jobRequired") });
      return;
    }
    if (requiresDiscardReason(status)) {
      pending.current = { id, status };
      setDiscardOpen(true);
      return;
    }
    setCandidates((items) =>
      items.map((item) => (item.id === id ? { ...item, status } : item)),
    );
    if (detail?.id === id) setDetail({ ...detail, status });
    void move(id, status);
  }

  async function assignJob(candidateId: string, jobId: string) {
    setJobBusy(true);
    try {
      const response = await fetch(`/api/candidates/${candidateId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: jobId || null }),
      });
      if (!response.ok) {
        sileo.error({ title: t("ficha.jobSaveError") });
        return;
      }
      const body = (await response.json()) as { candidate: Candidate };
      setDetail(body.candidate);
      setCandidates((items) =>
        items.map((item) => (item.id === candidateId ? body.candidate : item)),
      );
      sileo.success({ title: t("ficha.jobSaved") });
    } catch {
      sileo.error({ title: t("ficha.jobSaveError") });
    } finally {
      setJobBusy(false);
    }
  }

  async function saveJobFields(candidateId: string, requiredFields: ScreeningFieldId[]): Promise<boolean> {
    const candidate =
      detail?.id === candidateId
        ? detail
        : candidates.find((item) => item.id === candidateId);
    const jobId = candidate?.jobId;
    if (!jobId) {
      sileo.error({ title: t("ficha.jobFieldsSaveError") });
      return false;
    }
    setJobBusy(true);
    try {
      const response = await fetch(`/api/jobs/${jobId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ requiredFields }),
      });
      if (!response.ok) {
        sileo.error({ title: t("ficha.jobFieldsSaveError") });
        return false;
      }
      const body = (await response.json()) as { job: Job };
      setJobs((items) => items.map((job) => (job.id === jobId ? body.job : job)));
      sileo.success({ title: t("ficha.jobFieldsSaved") });
      return true;
    } catch {
      sileo.error({ title: t("ficha.jobFieldsSaveError") });
      return false;
    } finally {
      setJobBusy(false);
    }
  }

  async function saveFichaProfile(
    candidateId: string,
    fields: {
      firstName: string;
      lastName: string;
      pronouns: string;
      gender: string;
      notes: string;
      salaryExpectation: string;
      salaryCurrency: SalaryCurrency;
    },
  ) {
    setProfileBusy(true);
    try {
      const response = await fetch(`/api/candidates/${candidateId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          firstName: fields.firstName,
          lastName: fields.lastName,
          pronouns: fields.pronouns.trim() === "" ? null : fields.pronouns.trim(),
          gender: fields.gender.trim() === "" ? null : fields.gender.trim(),
          notes: fields.notes,
          salaryExpectation: fields.salaryExpectation.trim() === "" ? null : fields.salaryExpectation,
          salaryCurrency: fields.salaryCurrency,
        }),
      });
      if (!response.ok) {
        let detailMsg = "";
        try {
          const payload = (await response.json()) as { error?: string };
          if (payload.error) detailMsg = String(payload.error);
        } catch {
          /* ignore */
        }
        sileo.error({
          title: t("ficha.profileSaveError"),
          ...(detailMsg ? { description: detailMsg } : {}),
        });
        return;
      }
      const body = (await response.json()) as { candidate: Candidate };
      setDetail(body.candidate);
      setCandidates((items) =>
        items.map((item) => (item.id === candidateId ? body.candidate : item)),
      );
      sileo.success({ title: t("ficha.profileSaved") });
      closeFicha();
      if (body.candidate.autoMode) void load();
    } catch (error) {
      sileo.error({
        title: t("ficha.profileSaveError"),
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setProfileBusy(false);
    }
  }

  async function uploadFichaCv(candidateId: string, file: File) {
    const name = file.name.toLowerCase();
    const allowed = /\.(pdf|doc|docx|rtf|txt|odt)$/.test(name);
    if (!allowed) {
      sileo.error({ title: t("ficha.cvTypeError") });
      return;
    }
    if (file.size > CV_MAX_BYTES) {
      sileo.error({ title: t("ficha.cvSizeError") });
      return;
    }
    setCvBusy(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch(`/api/candidates/${candidateId}/cv`, {
        method: "POST",
        body,
      });
      if (!response.ok) {
        let errorCode = "";
        try {
          const payload = (await response.json()) as { error?: string };
          errorCode = payload.error ?? "";
        } catch {
          /* ignore */
        }
        if (errorCode === "type") {
          sileo.error({ title: t("ficha.cvTypeError") });
        } else if (errorCode === "size") {
          sileo.error({ title: t("ficha.cvSizeError") });
        } else {
          sileo.error({ title: t("ficha.cvUploadError") });
        }
        return;
      }
      const payload = (await response.json()) as { candidate: Candidate };
      setDetail(payload.candidate);
      setCandidates((items) =>
        items.map((item) => (item.id === candidateId ? payload.candidate : item)),
      );
      sileo.success({ title: t("ficha.cvUploaded") });
    } catch {
      sileo.error({ title: t("ficha.cvUploadError") });
    } finally {
      setCvBusy(false);
    }
  }

  function closeFicha() {
    setDeleteConfirmOpen(false);
    setFichaId(null);
  }

  function closeCallDialog() {
    setCallId(null);
    setCallPhase("checking");
    setCallNote("");
  }

  async function checkCallCalendar() {
    setCallPhase("checking");
    setCallNote("");
    try {
      const upcoming = await fetch("/api/calendar/upcoming");
      if (upcoming.status === 401) {
        setCallPhase("auth");
        setCallNote(t("candidates.callDisconnected"));
        return;
      }
      if (!upcoming.ok) {
        setCallPhase("error");
        setCallNote(t("candidates.callError"));
        return;
      }
      setCallPhase("ready");
    } catch {
      setCallPhase("error");
      setCallNote(t("candidates.callError"));
    }
  }

  async function openCallDialog(id: string) {
    setCallId(id);
    setCallStart(defaultCallLocalValue());
    setCallDuration(30);
    await checkCallCalendar();
  }

  async function reconnectCallCalendar() {
    setCallPhase("checking");
    setCallNote("");
    try {
      const { idToken, googleAccessToken } = await googleSignIn();
      if (!googleAccessToken) throw new Error("calendar");
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken, googleAccessToken }),
      });
      if (!response.ok) throw new Error("auth");
      const body = (await response.json()) as { calendar?: boolean };
      if (!body.calendar) throw new Error("calendar");
      await checkCallCalendar();
    } catch {
      setCallPhase("auth");
      setCallNote(t("candidates.callDisconnected"));
    }
  }

  async function submitCall(event: FormEvent) {
    event.preventDefault();
    if (!callId || callPhase === "saving") return;
    const start = new Date(callStart);
    if (Number.isNaN(start.getTime())) {
      setCallPhase("error");
      setCallNote(t("candidates.callError"));
      return;
    }
    setCallPhase("saving");
    setCallNote("");
    try {
      const response = await fetch(`/api/candidates/${callId}/call`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          start: start.toISOString(),
          durationMinutes: callDuration,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });
      if (response.status === 401) {
        setCallPhase("auth");
        setCallNote(t("candidates.callDisconnected"));
        sileo.error({ title: t("candidates.callDisconnected") });
        return;
      }
      if (!response.ok) {
        setCallPhase("error");
        setCallNote(t("candidates.callError"));
        sileo.error({ title: t("candidates.callError") });
        return;
      }
      setCallPhase("done");
      setCallNote(t("candidates.callSaved"));
      sileo.success({ title: t("candidates.callSaved") });
      trackEvent("candidate_call_scheduled", { id: callId });
    } catch {
      setCallPhase("error");
      setCallNote(t("candidates.callError"));
      sileo.error({ title: t("candidates.callError") });
    }
  }

  async function permanentlyDeleteContact() {
    if (!fichaId || deleteBusy) return;
    const id = fichaId;
    setDeleteBusy(true);
    try {
      const response = await fetch(`/api/candidates/${id}`, { method: "DELETE" });
      if (!response.ok) {
        sileo.error({ title: t("ficha.deleteError") });
        return;
      }
      setCandidates((items) => items.filter((item) => item.id !== id));
      if (chatId === id) closeChat();
      setDeleteConfirmOpen(false);
      setFichaId(null);
      setDetail(null);
      sileo.success({ title: t("ficha.deleted") });
      await load();
    } catch {
      sileo.error({ title: t("ficha.deleteError") });
    } finally {
      setDeleteBusy(false);
    }
  }

  function closeDiscard(open: boolean) {
    setDiscardOpen(open);
    if (!open) pending.current = null;
  }

  function closeChat() {
    if (waReady === false) return;
    setChatOpen(false);
    setChatId(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("c");
    window.history.replaceState(null, "", url);
  }

  function toggleChat(id: string) {
    if (dragging.current || Date.now() < dragUntil.current) return;
    if (chatOpen && chatId === id) {
      closeChat();
      return;
    }
    setChatId(id);
    setChatOpen(true);
    const url = new URL(window.location.href);
    url.searchParams.set("c", id);
    window.history.replaceState(null, "", url);
  }

  function noteDragActivity(active: boolean) {
    document.body.classList.toggle("is-grabbing", active);
    dragging.current = active;
    if (!active) dragUntil.current = Date.now() + 250;
  }

  return (
    <>
      <div
        className={`desk${chatOpen || chatPresent ? " desk-chat-open" : ""}`}
        data-wa-board-locked={waReady === false ? "true" : undefined}
      >
      <div inert={waReady === false ? true : undefined}>
      <div className="row toolbar board-toolbar">
        <button
          className="primary btn-with-icon"
          type="button"
          data-action="invite"
          onClick={() => { setInvitePhase("idle"); setInviteOpen(true); }}
        >
          <WhatsAppIcon brand className="btn-wa-icon" />
          {t("candidates.invite")}
        </button>
        <button
          className="ghost btn-with-icon"
          type="button"
          data-action="create-candidate"
          onClick={() => { setCreatePhase("idle"); setCreateOpen(true); }}
        >
          <PlusIcon className="size-4" aria-hidden />
          {t("candidates.create")}
        </button>
        {waReady === false && !chatOpen ? (
          <button
            className="ghost btn-with-icon"
            type="button"
            data-action="link-whatsapp"
            onClick={() => {
              setChatOpen(true);
            }}
          >
            <WhatsAppIcon brand className="btn-wa-icon" />
            {t("candidates.linkWhatsApp")}
          </button>
        ) : null}
      </div>
      <p className="live" role="status">{phase === "loading" ? loadingNote : ""}</p>
      <Stage show={phase === "loading"} className="board-stage"><BoardSkeleton /></Stage>
      <Stage show={phase === "error"}>
        <div>
          <p role="alert">{loadError}</p>
          <button className="primary" type="button" data-action="retry-board" onClick={() => void load()}>{t("common.retry")}</button>
        </div>
      </Stage>
      <Stage show={phase === "ready"} className="board-stage">
        <div
          className="board-scroll"
          data-fade-left={boardFades.fadeLeft ? "true" : "false"}
          data-fade-right={boardFades.fadeRight ? "true" : "false"}
        >
          <KanbanBoardProvider>
            <KanbanBoard ref={boardScrollRef} className="board items-stretch">
              {boardColumns.map((column) => {
                const copy = statusCopy(column.id);
                return (
                <BoardColumn
                  key={column.id}
                  column={{ ...column, label: copy.label, subtitle: copy.subtitle, description: copy.description }}
                  candidates={candidates.filter((item) =>
                    (column.statuses as readonly Status[]).includes(item.status),
                  )}
                  jobs={jobs}
                  jobTagNone={t("candidates.jobTagNone")}
                  jobTagLabel={(job) => t("candidates.jobTag", { job })}
                  unnamed={unnamed}
                  viewFicha={t("candidates.viewFicha")}
                  openFichaLabel={(name) => t("candidates.openFicha", { name })}
                  scheduleCall={t("candidates.scheduleCall")}
                  scheduleCallLabel={(name) => t("candidates.scheduleCallFor", { name })}
                  onOpen={toggleChat}
                  onOpenFicha={(id) => setFichaId(id)}
                  onScheduleCall={(id) => void openCallDialog(id)}
                  onMove={requestMove}
                  onDragActivity={noteDragActivity}
                />
                );
              })}
              <KanbanBoardExtraMargin />
            </KanbanBoard>
          </KanbanBoardProvider>
        </div>
      </Stage>
      <Stage show={phase === "ready" && candidates.length === 0}>
        <p className="empty">{t("candidates.empty")}</p>
      </Stage>
      </div>
      <RecruiterChat
        candidates={candidates}
        open={chatOpen}
        openId={chatId}
        phase={phase}
        onClose={closeChat}
        onOpenFicha={(id) => setFichaId(id)}
        onRefresh={() => void load()}
        onWaLinked={markWaLinked}
        onPresenceChange={setChatPresent}
      />
      </div>

      <Dialog open={Boolean(fichaId)} onOpenChange={(open) => { if (!open) closeFicha(); }}>
        <DialogContent
          className="dialog dialog-candidate flex h-[min(84vh,40rem)] max-h-[min(84vh,40rem)] min-h-0 flex-col gap-4 overflow-hidden sm:max-w-xl"
          showCloseButton={false}
          aria-describedby={undefined}
        >
          <DialogHeader className="shrink-0">
            <DialogTitle>{t("ficha.title")}</DialogTitle>
            <DialogDescription className="sr-only">
              {t("ficha.description")}
            </DialogDescription>
          </DialogHeader>
          <Stage show={detailPhase === "loading"} className="dialog-candidate-body">
            <div className="skeleton ficha-skeleton" aria-busy="true" inert aria-hidden="true">
              <Skeleton className="ficha-skel-title" />
              <Skeleton className="ficha-skel-chip" />
              <Skeleton className="ficha-skel-line ficha-skel-line-short" />
            </div>
          </Stage>
          <Stage show={detailPhase === "error"} className="dialog-candidate-body">
            <p role="alert">{t("ficha.loadError")}</p>
          </Stage>
          <Stage show={Boolean(detail) && detailPhase === "ready"} className="ficha-stage">
            <div
              className="dialog-candidate-scroll-fade"
              data-fade-bottom={fichaFades.fadeBottom ? "true" : "false"}
              data-fade-right={fichaFades.fadeRight ? "true" : "false"}
            >
              <div ref={fichaScrollRef} className="dialog-candidate-body" data-scroll="ficha">
                {detail ? (
                  <FichaBody
                    detail={detail}
                    unnamed={unnamed}
                    statusLabel={statusCopy(detail.status).label}
                    statusTitle={statusCopy(detail.status).description}
                    cvLabel={t("ficha.cv")}
                    cvDownload={t("ficha.cvDownload")}
                    cvNotReady={t("ficha.cvNotReady")}
                    cvDropHint={t("ficha.cvDropHint")}
                    cvDropActive={t("ficha.cvDropActive")}
                    cvReplace={t("ficha.cvReplace")}
                    cvUploading={t("ficha.cvUploading")}
                    jobs={jobs}
                    jobLabel={t("ficha.job")}
                    jobNone={t("ficha.jobNone")}
                    jobSearch={t("ficha.jobSearch")}
                    jobEmpty={t("ficha.jobEmpty")}
                    jobUnavailable={t("ficha.jobUnavailable")}
                    jobFieldsLabel={t("ficha.jobFields")}
                    jobFieldsHint={t("ficha.jobFieldsHint")}
                    jobFieldLabel={(field) => t(`jobs.fields.${field}`)}
                    jobFieldLocked={t("jobs.requiredLocked")}
                    jobFieldRequired={t("jobs.requiredOn")}
                    jobFieldOptional={t("jobs.optional")}
                    jobFieldsEdit={t("ficha.jobFieldsEdit")}
                    jobFieldsSave={t("ficha.jobFieldsSave")}
                    jobFieldsCancel={t("common.cancel")}
                    jobFieldsTitle={t("ficha.jobFieldsTitle")}
                    firstNameLabel={t("ficha.firstName")}
                    lastNameLabel={t("ficha.lastName")}
                    pronounsLabel={t("ficha.pronouns")}
                    pronounsPlaceholder={t("ficha.pronounsPlaceholder")}
                    genderLabel={t("ficha.gender")}
                    genderNone={t("ficha.genderNone")}
                    genderOptionLabel={(value) => t(`ficha.genderOptions.${value}`)}
                    salaryLabel={t("ficha.salary")}
                    salaryPlaceholder={t("ficha.salaryPlaceholder")}
                    currencyLabel={t("ficha.currency")}
                    notesLabel={t("ficha.notes")}
                    notesPlaceholder={t("ficha.notesPlaceholder")}
                    jobBusy={jobBusy}
                    profileBusy={profileBusy}
                    cvBusy={cvBusy}
                    onAssignJob={(jobId) => void assignJob(detail.id, jobId)}
                    onSaveJobFields={(fields) => saveJobFields(detail.id, fields)}
                    onSaveProfile={(fields) => void saveFichaProfile(detail.id, fields)}
                    onUploadCv={(file) => void uploadFichaCv(detail.id, file)}
                    saveProfileRef={fichaSaveProfileRef}
                  />
                ) : null}
              </div>
            </div>
          </Stage>
          <DialogFooter className="ficha-footer shrink-0 sm:justify-between">
            <Button
              type="button"
              variant="destructive"
              data-action="delete-contact"
              disabled={deleteBusy || detailPhase !== "ready" || !detail}
              onClick={() => setDeleteConfirmOpen(true)}
            >
              <Trash2Icon aria-hidden="true" />
              {t("ficha.deleteContact")}
            </Button>
            <div className="ficha-footer-actions">
              <Button type="button" variant="outline" data-action="close-ficha" onClick={closeFicha}>
                {t("common.close")}
              </Button>
              <Button
                type="button"
                data-action="save-ficha-profile"
                disabled={profileBusy || detailPhase !== "ready" || !detail}
                autoFocus={detailPhase === "ready"}
                onClick={() => fichaSaveProfileRef.current?.()}
              >
                {t("ficha.saveProfile")}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteConfirmOpen} onOpenChange={(open) => { if (!deleteBusy) setDeleteConfirmOpen(open); }}>
        <AlertDialogContent data-dialog="delete-contact" size="default">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("ficha.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("ficha.deleteWarning")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-action="cancel-delete-contact" disabled={deleteBusy}>
              {t("common.cancel")}
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              data-action="confirm-delete-contact"
              disabled={deleteBusy}
              onClick={() => void permanentlyDeleteContact()}
            >
              {deleteBusy ? t("ficha.deleteBusy") : t("ficha.deleteConfirm")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={Boolean(callId)} onOpenChange={(open) => { if (!open) closeCallDialog(); }}>
        <DialogContent className="dialog call-dialog sm:max-w-md" data-dialog="schedule-call">
          <DialogHeader>
            <DialogTitle>{t("candidates.callTitle")}</DialogTitle>
            <DialogDescription>{t("candidates.callDescription")}</DialogDescription>
          </DialogHeader>
          {callPhase === "checking" ? (
            <p className="call-status" role="status">{t("common.loading")}</p>
          ) : null}
          {callPhase === "auth" ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4" role="alert">
              <p className="call-status mb-3">{callNote || t("candidates.callDisconnected")}</p>
              <Button type="button" variant="outline" data-action="reconnect-calendar-call" onClick={() => void reconnectCallCalendar()}>
                {t("calendar.signInAgain")}
              </Button>
            </div>
          ) : null}
          {callPhase === "ready" || callPhase === "saving" || callPhase === "done" || callPhase === "error" ? (
            <form className="flex flex-col gap-3" data-form="schedule-call" onSubmit={(event) => void submitCall(event)}>
              <label className="field">
                {t("candidates.callWhen")}
                <Input
                  type="datetime-local"
                  data-field="call-start"
                  value={callStart}
                  onChange={(event) => setCallStart(event.target.value)}
                  required
                  disabled={callPhase === "saving" || callPhase === "done"}
                />
              </label>
              <label className="field">
                {t("candidates.callDuration")}
                <select
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                  data-field="call-duration"
                  value={callDuration}
                  onChange={(event) => setCallDuration(Number(event.target.value) as (typeof CALL_DURATIONS)[number])}
                  disabled={callPhase === "saving" || callPhase === "done"}
                >
                  {CALL_DURATIONS.map((minutes) => (
                    <option key={minutes} value={minutes}>
                      {t("candidates.callDurationMinutes", { minutes })}
                    </option>
                  ))}
                </select>
              </label>
              {callNote ? (
                <p className="call-status" role={callPhase === "done" ? "status" : "alert"} data-call-note={callPhase}>
                  {callNote}
                </p>
              ) : null}
              <DialogFooter>
                <Button type="button" variant="outline" data-action="close-call" onClick={closeCallDialog}>
                  {t("common.close")}
                </Button>
                {callPhase !== "done" ? (
                  <Button type="submit" data-action="submit-call" disabled={callPhase === "saving"}>
                    {callPhase === "saving" ? t("candidates.callSaving") : t("candidates.callSubmit")}
                  </Button>
                ) : null}
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={discardOpen} onOpenChange={closeDiscard}>
        <DialogContent className="dialog dialog-discard sm:max-w-md" showCloseButton={false} data-dialog="discard">
          <form
            className="contents"
            onSubmit={(event) => {
              event.preventDefault();
              const reason = String(new FormData(event.currentTarget).get("reason") ?? "");
              const target = pending.current;
              pending.current = null;
              setDiscardOpen(false);
              if (target && reason.trim()) {
                const current =
                  candidates.find((item) => item.id === target.id)
                  ?? (detail?.id === target.id ? detail : undefined);
                if (statusRequiresJob(target.status) && current && !candidateHasJob(current)) {
                  sileo.error({ title: t("candidates.jobRequired") });
                  return;
                }
                setCandidates((items) =>
                  items.map((item) => (item.id === target.id ? { ...item, status: target.status } : item)),
                );
                void move(target.id, target.status, reason.trim());
              }
            }}
          >
            <DialogHeader>
              <DialogTitle>{t("discard.title")}</DialogTitle>
              <DialogDescription>
                {t("discard.description")}
              </DialogDescription>
            </DialogHeader>
            <label className="field">
              {t("discard.reason")}
              <Input name="reason" data-field="discard-reason" autoComplete="off" spellCheck={false} required autoFocus />
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" data-action="cancel-discard" onClick={() => closeDiscard(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" variant="destructive" data-action="confirm-discard">
                {t("discard.confirm")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent
          className="dialog dialog-create-candidate flex min-h-0 max-h-[min(84vh,36rem)] flex-col gap-4 overflow-hidden sm:max-w-md"
          showCloseButton={false}
          data-dialog="create-candidate"
        >
          <form
            className="contents"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const firstName = String(form.get("firstName") ?? "").trim();
              const lastName = String(form.get("lastName") ?? "").trim();
              const email = String(form.get("email") ?? "").trim();
              const phone = String(form.get("phone") ?? "").trim();
              if (!firstName || !lastName || !email) return;
              setCreatePhase("loading");
              void fetch("/api/candidates", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ firstName, lastName, email, phone: phone || undefined }),
              }).then(async (response) => {
                if (!response.ok) {
                  setCreatePhase("error");
                  sileo.error({ title: t("createCandidate.error") });
                  return;
                }
                sileo.success({ title: t("createCandidate.created") });
                setCreateOpen(false);
                setCreatePhase("idle");
                await load();
              }).catch(() => {
                setCreatePhase("error");
                sileo.error({ title: t("createCandidate.error") });
              });
            }}
          >
            <DialogHeader className="shrink-0">
              <DialogTitle data-dialog-title="create-candidate">{t("createCandidate.title")}</DialogTitle>
              <DialogDescription>{t("createCandidate.description")}</DialogDescription>
            </DialogHeader>
            <div className="dialog-create-candidate-body">
              <label className="field">
                {t("createCandidate.firstName")}
                <Input name="firstName" data-field="create-first-name" autoComplete="given-name" required autoFocus />
              </label>
              <label className="field">
                {t("createCandidate.lastName")}
                <Input name="lastName" data-field="create-last-name" autoComplete="family-name" required />
              </label>
              <label className="field">
                {t("createCandidate.email")}
                <Input name="email" type="email" data-field="create-email" autoComplete="email" required />
              </label>
              <label className="field">
                {t("createCandidate.phone")}
                <PhoneCountryField name="phone" dataField="create-phone" defaultCountry="MX" />
              </label>
            </div>
            <DialogFooter className="shrink-0">
              <Button type="button" variant="outline" data-action="close-create" onClick={() => setCreateOpen(false)}>
                {t("common.close")}
              </Button>
              <Button type="submit" data-action="submit-create" disabled={createPhase === "loading"}>
                {t("createCandidate.submit")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="dialog dialog-invite sm:max-w-md" showCloseButton={false} data-dialog="invite">
          <form
            className="contents"
            onSubmit={(event) => {
              event.preventDefault();
              const phone = String(new FormData(event.currentTarget).get("phone") ?? "").trim();
              if (!phone) {
                sileo.error({ title: t("invite.error") });
                return;
              }
              setInvitePhase("loading");
              void fetch("/api/invite", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ phone }),
              }).then(async (response) => {
                if (!response.ok) {
                  setInvitePhase("error");
                  sileo.error({ title: t("invite.error") });
                  return;
                }
                const body = (await response.json()) as { pending?: boolean };
                if (body.pending) {
                  setInvitePhase("pending");
                  sileo.info({ title: t("invite.pending") });
                } else {
                  setInvitePhase("sent");
                  sileo.success({ title: t("invite.sent") });
                }
                await load();
              }).catch(() => {
                setInvitePhase("error");
                sileo.error({ title: t("invite.error") });
              });
            }}
          >
            <DialogHeader>
              <DialogTitle className="dialog-title-with-icon" data-dialog-title="invite">
                <WhatsAppIcon brand className="dialog-wa-icon" />
                {t("invite.title")}
              </DialogTitle>
              <DialogDescription>
                {t("invite.description")}
              </DialogDescription>
            </DialogHeader>
            <Stage show={invitePhase === "loading"} className="dialog-invite-body">
              <div className="skeleton" aria-busy="true" inert aria-hidden="true">
                <p>{t("invite.sending")}</p>
              </div>
            </Stage>
            <Stage show={invitePhase !== "loading"} className="dialog-invite-body">
              <label className="field">
                {t("invite.phone")}
                <PhoneCountryField name="phone" dataField="invite-phone" defaultCountry="MX" autoFocus />
              </label>
            </Stage>
            <DialogFooter>
              <Button type="button" variant="outline" data-action="close-invite" onClick={() => setInviteOpen(false)}>
                {t("common.close")}
              </Button>
              <Button type="submit" data-action="send-invite" disabled={invitePhase === "loading"}>
                {t("invite.submit")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function BoardSkeleton() {
  return (
    <div className="board skeleton flex h-full flex-grow items-stretch gap-x-2 overflow-x-auto py-1" aria-busy="true" inert aria-hidden="true">
      {boardColumns.map((column) => (
        <section
          key={column.id}
          className={cn(kanbanBoardColumnClassNames, "column", "h-full", column.kind === "outcomes" && "column-outcomes")}
          data-status={column.id}
        >
          {column.kind === "outcomes" ? (
            <div className="outcome-lanes column-cards">
              {column.statuses.map((status) => (
                <div key={status} className="outcome-lane" data-status={status}>
                  <div className="outcome-lane-header">
                    <Skeleton className="h-3.5 w-24 shrink-0 rounded-md" />
                    <Skeleton className="h-3.5 w-5 shrink-0 rounded-md" />
                  </div>
                  <div className="outcome-lane-cards" />
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2 px-2 py-1">
                <Skeleton className="h-4 w-28 shrink-0 rounded-md" />
                <Skeleton className="h-4 w-6 shrink-0 rounded-md" />
              </div>
              <div className="column-cards flex min-h-0 flex-grow flex-col gap-2 overflow-y-auto px-2 py-1">
                <Skeleton className="card h-[4.75rem] w-full shrink-0 rounded-lg" />
                <Skeleton className="card h-[4.75rem] w-full shrink-0 rounded-lg" />
                <Skeleton className="min-h-8 w-full flex-1 rounded-lg" />
              </div>
            </>
          )}
        </section>
      ))}
    </div>
  );
}

function BoardColumn({
  column,
  candidates,
  jobs,
  jobTagNone,
  jobTagLabel,
  unnamed,
  viewFicha,
  openFichaLabel,
  scheduleCall,
  scheduleCallLabel,
  onOpen,
  onOpenFicha,
  onScheduleCall,
  onMove,
  onDragActivity,
}: {
  column: BoardColumnDef;
  candidates: Candidate[];
  jobs: Job[];
  jobTagNone: string;
  jobTagLabel: (job: string) => string;
  unnamed: string;
  viewFicha: string;
  openFichaLabel: (name: string) => string;
  scheduleCall: string;
  scheduleCallLabel: (name: string) => string;
  onOpen: (id: string) => void;
  onOpenFicha: (id: string) => void;
  onScheduleCall: (id: string) => void;
  onMove: (id: string, status: Status) => void;
  onDragActivity: (active: boolean) => void;
}) {
  if (column.kind === "outcomes") {
    return (
      <OutcomesColumn
        column={column}
        candidates={candidates}
        jobs={jobs}
        jobTagNone={jobTagNone}
        jobTagLabel={jobTagLabel}
        unnamed={unnamed}
        viewFicha={viewFicha}
        openFichaLabel={openFichaLabel}
        scheduleCall={scheduleCall}
        scheduleCallLabel={scheduleCallLabel}
        onOpen={onOpen}
        onOpenFicha={onOpenFicha}
        onScheduleCall={onScheduleCall}
        onMove={onMove}
        onDragActivity={onDragActivity}
      />
    );
  }

  const status = column.id;

  function handleDropOverColumn(dataTransferData: string) {
    const card = JSON.parse(dataTransferData) as CardPayload;
    onMove(card.id, status);
  }

  function handleDropOverListItem(cardId: string) {
    return (dataTransferData: string, _dropDirection: KanbanBoardDropDirection) => {
      const card = JSON.parse(dataTransferData) as CardPayload;
      if (card.id === cardId) return;
      onMove(card.id, status);
    };
  }

  return (
    <KanbanBoardColumn
      columnId={column.id}
      className="column"
      aria-label={column.label}
      data-status={column.id}
      onDropOverColumn={handleDropOverColumn}
    >
      <KanbanBoardColumnHeader title={column.description}>
        <KanbanBoardColumnTitle columnId={column.id}>
          <KanbanColorCircle color={column.color} />
          <span className="column-title-stack">
            <span>{column.label}</span>
            {column.subtitle ? <span className="column-subtitle">{column.subtitle}</span> : null}
          </span>
        </KanbanBoardColumnTitle>
        <span className="count">{candidates.length}</span>
      </KanbanBoardColumnHeader>
      <KanbanBoardColumnList className="column-cards">
        {candidates.map((candidate) => (
          <KanbanBoardColumnListItem
            key={candidate.id}
            cardId={candidate.id}
            onDropOverListItem={handleDropOverListItem(candidate.id)}
          >
            <CandidateCard
              candidate={candidate}
              jobs={jobs}
              jobTagNone={jobTagNone}
              jobTagLabel={jobTagLabel}
              unnamed={unnamed}
              viewFicha={viewFicha}
              openFichaLabel={openFichaLabel}
              scheduleCall={scheduleCall}
              scheduleCallLabel={scheduleCallLabel}
              onOpen={onOpen}
              onOpenFicha={onOpenFicha}
              onScheduleCall={onScheduleCall}
              onDragActivity={onDragActivity}
            />
          </KanbanBoardColumnListItem>
        ))}
      </KanbanBoardColumnList>
    </KanbanBoardColumn>
  );
}

function OutcomesColumn({
  column,
  candidates,
  jobs,
  jobTagNone,
  jobTagLabel,
  unnamed,
  viewFicha,
  openFichaLabel,
  scheduleCall,
  scheduleCallLabel,
  onOpen,
  onOpenFicha,
  onScheduleCall,
  onMove,
  onDragActivity,
}: {
  column: Extract<BoardColumnDef, { kind: "outcomes" }>;
  candidates: Candidate[];
  jobs: Job[];
  jobTagNone: string;
  jobTagLabel: (job: string) => string;
  unnamed: string;
  viewFicha: string;
  openFichaLabel: (name: string) => string;
  scheduleCall: string;
  scheduleCallLabel: (name: string) => string;
  onOpen: (id: string) => void;
  onOpenFicha: (id: string) => void;
  onScheduleCall: (id: string) => void;
  onMove: (id: string, status: Status) => void;
  onDragActivity: (active: boolean) => void;
}) {
  const statusCopy = useStatusCopy();
  const lanes = column.statuses.map((status) => {
    const base = statusColumn(status)!;
    const copy = statusCopy(status);
    return {
    status,
    meta: { ...base, label: copy.label, subtitle: copy.subtitle, description: copy.description },
    items: candidates.filter((item) => item.status === status),
  };
  });

  return (
    <KanbanBoardColumn
      columnId={column.id}
      className="column column-outcomes"
      aria-label={column.description}
      data-status={column.id}
      onDropOverColumn={() => {
        /* Drop onto a Hired / Rejected / On Hold lane instead. */
      }}
    >
      <div className="outcome-lanes column-cards">
        {lanes.map((lane) => (
          <OutcomeLane
            key={lane.status}
            status={lane.status}
            label={lane.meta.label}
            subtitle={lane.meta.subtitle}
            description={lane.meta.description}
            color={lane.meta.color}
            candidates={lane.items}
            jobs={jobs}
            jobTagNone={jobTagNone}
            jobTagLabel={jobTagLabel}
            unnamed={unnamed}
            viewFicha={viewFicha}
            openFichaLabel={openFichaLabel}
            scheduleCall={scheduleCall}
            scheduleCallLabel={scheduleCallLabel}
            onOpen={onOpen}
            onOpenFicha={onOpenFicha}
            onScheduleCall={onScheduleCall}
            onMove={onMove}
            onDragActivity={onDragActivity}
          />
        ))}
      </div>
    </KanbanBoardColumn>
  );
}

function OutcomeLane({
  status,
  label,
  subtitle,
  description,
  color,
  candidates,
  jobs,
  jobTagNone,
  jobTagLabel,
  unnamed,
  viewFicha,
  openFichaLabel,
  scheduleCall,
  scheduleCallLabel,
  onOpen,
  onOpenFicha,
  onScheduleCall,
  onMove,
  onDragActivity,
}: {
  status: Status;
  label: string;
  subtitle?: string;
  description: string;
  color: NonNullable<ReturnType<typeof statusColumn>>["color"];
  candidates: Candidate[];
  jobs: Job[];
  jobTagNone: string;
  jobTagLabel: (job: string) => string;
  unnamed: string;
  viewFicha: string;
  openFichaLabel: (name: string) => string;
  scheduleCall: string;
  scheduleCallLabel: (name: string) => string;
  onOpen: (id: string) => void;
  onOpenFicha: (id: string) => void;
  onScheduleCall: (id: string) => void;
  onMove: (id: string, status: Status) => void;
  onDragActivity: (active: boolean) => void;
}) {
  const [isOver, setIsOver] = useState(false);

  function acceptDrop(event: React.DragEvent) {
    if (!event.dataTransfer.types.includes("kanban-board-card")) return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  function handleDrop(event: React.DragEvent) {
    if (!acceptDrop(event)) return;
    const data = event.dataTransfer.getData("kanban-board-card");
    if (!data) return;
    const card = JSON.parse(data) as CardPayload;
    onMove(card.id, status);
    setIsOver(false);
  }

  function handleDropOverListItem(cardId: string) {
    return (dataTransferData: string, _dropDirection: KanbanBoardDropDirection) => {
      const card = JSON.parse(dataTransferData) as CardPayload;
      if (card.id === cardId) return;
      onMove(card.id, status);
    };
  }

  return (
    <section
      className={cn("outcome-lane", isOver && "is-over")}
      data-status={status}
      aria-label={label}
      onDragLeave={() => setIsOver(false)}
      onDragOver={(event) => {
        if (!acceptDrop(event)) return;
        setIsOver(true);
      }}
      onDrop={handleDrop}
    >
      <header className="outcome-lane-header" title={description}>
        <span className="outcome-lane-title">
          <KanbanColorCircle color={color} />
          <span className="column-title-stack">
            <span>{label}</span>
            {subtitle ? <span className="column-subtitle">{subtitle}</span> : null}
          </span>
        </span>
        <span className="count">{candidates.length}</span>
      </header>
      <KanbanBoardColumnList className="outcome-lane-cards">
        {candidates.map((candidate) => (
          <KanbanBoardColumnListItem
            key={candidate.id}
            cardId={candidate.id}
            onDropOverListItem={handleDropOverListItem(candidate.id)}
          >
            <CandidateCard
              candidate={candidate}
              showStatusChip
              jobs={jobs}
              jobTagNone={jobTagNone}
              jobTagLabel={jobTagLabel}
              unnamed={unnamed}
              viewFicha={viewFicha}
              openFichaLabel={openFichaLabel}
              scheduleCall={scheduleCall}
              scheduleCallLabel={scheduleCallLabel}
              onOpen={onOpen}
              onOpenFicha={onOpenFicha}
              onScheduleCall={onScheduleCall}
              onDragActivity={onDragActivity}
            />
          </KanbanBoardColumnListItem>
        ))}
      </KanbanBoardColumnList>
    </section>
  );
}

function CandidateCard({
  candidate,
  showStatusChip = false,
  jobs,
  jobTagNone,
  jobTagLabel,
  unnamed,
  viewFicha,
  openFichaLabel,
  scheduleCall,
  scheduleCallLabel,
  onOpen,
  onOpenFicha,
  onScheduleCall,
  onDragActivity,
}: {
  candidate: Candidate;
  showStatusChip?: boolean;
  jobs: Job[];
  jobTagNone: string;
  jobTagLabel: (job: string) => string;
  unnamed: string;
  viewFicha: string;
  openFichaLabel: (name: string) => string;
  scheduleCall: string;
  scheduleCallLabel: (name: string) => string;
  onOpen: (id: string) => void;
  onOpenFicha: (id: string) => void;
  onScheduleCall: (id: string) => void;
  onDragActivity: (active: boolean) => void;
}) {
  const t = useTranslations();
  const statusCopy = useStatusCopy();
  const payload: CardPayload = { id: candidate.id, status: candidate.status };
  const name = labelOf(candidate, unnamed);
  const base = statusColumn(candidate.status);
  const meta = base ? { ...base, ...statusCopy(candidate.status) } : undefined;
  const job = candidate.jobId
    ? jobs.find((item) => item.id === candidate.jobId)
    : undefined;
  const jobTitle = job?.title?.trim() || "";
  const hasJob = Boolean(jobTitle);
  const pronouns = candidate.profile.pronouns?.trim() || "";
  const genderRaw = candidate.profile.gender?.trim() || "";
  const genderLabel = genderRaw
    ? isGenderOption(genderRaw)
      ? t(`ficha.genderOptions.${genderRaw}`)
      : genderRaw
    : "";
  const identityMeta = [pronouns, genderLabel].filter(Boolean).join(" · ");

  function onCardClick() {
    onOpen(candidate.id);
  }

  function onFichaControlClick(event: SyntheticEvent) {
    event.stopPropagation();
    onOpenFicha(candidate.id);
  }

  function onCallControlClick(event: SyntheticEvent) {
    event.stopPropagation();
    onScheduleCall(candidate.id);
  }

  return (
    <KanbanBoardCard
      data={payload}
      className="card"
      data-candidate={candidate.id}
      data-status={candidate.status}
      onDragStart={() => onDragActivity(true)}
      onDragEnd={() => onDragActivity(false)}
      onClick={onCardClick}
    >
      <div className="card-identity">
        <div className="card-identity-open">
          <span
            className="card-identity-avatar-hit cursor-pointer"
            data-ficha-open
            role="button"
            tabIndex={-1}
            aria-label={openFichaLabel(name)}
            onClick={onFichaControlClick}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                event.stopPropagation();
                onOpenFicha(candidate.id);
              }
            }}
          >
            <CandidateAvatar
              id={candidate.id}
              name={candidate.profile.fullName}
              phone={candidate.phone}
              gender={candidate.profile.gender}
              size="sm"
              className="card-avatar"
            />
          </span>
          <div className="card-identity-copy">
            <KanbanBoardCardTitle
              data-ficha-open
              className="card-identity-name-hit cursor-pointer hover:underline"
              onClick={onFichaControlClick}
            >
              {name}
            </KanbanBoardCardTitle>
            {identityMeta ? (
              <p className="card-identity-meta" data-field="card-pronouns-gender">
                {identityMeta}
              </p>
            ) : null}
            <KanbanBoardCardDescription>
              {candidate.summary || candidate.channel}
            </KanbanBoardCardDescription>
            <Badge
              variant={hasJob ? "secondary" : "outline"}
              className={cn("card-job-tag", !hasJob && "card-job-tag-empty")}
              data-job-tag={hasJob ? "assigned" : "none"}
              title={hasJob ? jobTagLabel(jobTitle) : jobTagNone}
              aria-label={hasJob ? jobTagLabel(jobTitle) : jobTagNone}
            >
              {hasJob ? jobTitle : jobTagNone}
            </Badge>
            {showStatusChip && isOutcomeStatus(candidate.status) ? (
              <StatusChip
                status={candidate.status}
                label={meta?.label}
                title={meta?.description}
                className="card-status-chip"
              />
            ) : null}
          </div>
        </div>
        <span className="card-actions">
          <span
            className="card-call inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border"
            data-action="schedule-call"
            role="button"
            tabIndex={-1}
            aria-label={scheduleCallLabel(name)}
            title={scheduleCall}
            onClick={onCallControlClick}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                event.stopPropagation();
                onScheduleCall(candidate.id);
              }
            }}
          >
            <PhoneIcon className="size-3.5" aria-hidden="true" />
          </span>
          <span
            className="card-ficha inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border"
            data-ficha-open
            data-action="view-ficha"
            role="button"
            tabIndex={-1}
            aria-label={viewFicha}
            title={viewFicha}
            onClick={onFichaControlClick}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                event.stopPropagation();
                onOpenFicha(candidate.id);
              }
            }}
          >
            <IdCardIcon className="size-3.5" aria-hidden="true" />
          </span>
        </span>
      </div>
    </KanbanBoardCard>
  );
}
