"use client";

import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import { useTranslations } from "next-intl";
import { STATUSES, type Candidate, type Status } from "@sazon/screening";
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
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { RecruiterChat } from "@/components/recruiter-chat";
import { Stage } from "@/components/stage";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import type { Job } from "@/lib/jobs";
import { allowWaSimulate } from "@/lib/wa-simulate";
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
import { useStatusCopy } from "@/hooks/use-status-copy";
import { DownloadIcon, IdCardIcon } from "lucide-react";
import { sileo } from "sileo";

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
  jobs,
  jobLabel,
  jobNone,
  moveStatusLabel,
  statusCopy,
  jobBusy,
  onAssignJob,
  onMoveStatus,
}: {
  detail: Candidate;
  unnamed: string;
  statusLabel: string;
  statusTitle: string;
  cvLabel: string;
  cvDownload: string;
  cvNotReady: string;
  jobs: Job[];
  jobLabel: string;
  jobNone: string;
  moveStatusLabel: string;
  statusCopy: (status: Status) => { label: string; description: string };
  jobBusy: boolean;
  onAssignJob: (jobId: string) => void;
  onMoveStatus: (status: Status) => void;
}) {
  const cvUrl = resolveCvUrl(detail);
  return (
    <>
      <div className="ficha-head">
        <CandidateAvatar
          id={detail.id}
          name={detail.profile.fullName}
          phone={detail.phone}
          size="lg"
          className="ficha-avatar"
        />
        <div className="ficha-head-copy">
          <h1>{labelOf(detail, unnamed)}</h1>
          <StatusChip
            status={detail.status}
            label={statusLabel}
            title={statusTitle}
          />
        </div>
      </div>
      <label className="settings-field ficha-job">
        <span>{jobLabel}</span>
        <select
          value={detail.jobId ?? ""}
          disabled={jobBusy}
          data-field="candidate-job"
          onChange={(event) => onAssignJob(event.target.value)}
        >
          <option value="">{jobNone}</option>
          {jobs.map((job) => (
            <option key={job.id} value={job.id}>
              {job.title}
            </option>
          ))}
        </select>
      </label>
      <section className="ficha-cv" aria-label={cvLabel}>
        {cvUrl ? (
          <Button type="button" variant="outline" asChild>
            <a href={cvUrl} download data-action="download-cv">
              <DownloadIcon aria-hidden="true" />
              {cvDownload}
            </a>
          </Button>
        ) : (
          <p className="ficha-cv-empty">{cvNotReady}</p>
        )}
      </section>
      <div className="moves" aria-label={moveStatusLabel}>
        {STATUSES.filter((status) => status !== detail.status).map((status) => {
          const copy = statusCopy(status);
          return (
            <StatusChip
              key={status}
              status={status}
              label={copy.label}
              title={copy.description}
              interactive
              onClick={() => onMoveStatus(status)}
            />
          );
        })}
      </div>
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
  const [detail, setDetail] = useState<Candidate | null>(null);
  const [detailPhase, setDetailPhase] = useState<Phase>("ready");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitePhase, setInvitePhase] = useState<"idle" | "loading" | "sent" | "pending" | "error">("idle");
  const [discardOpen, setDiscardOpen] = useState(false);
  const [loadingNote, setLoadingNote] = useState("");
  const [waReady, setWaReady] = useState<boolean | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobBusy, setJobBusy] = useState(false);
  const pending = useRef<{ id: string; status: Status } | null>(null);
  const dragging = useRef(false);
  const dragUntil = useRef(0);
  const markWaLinked = useCallback(() => setWaReady(true), []);

  const loadJobs = useCallback(async () => {
    try {
      const response = await fetch("/api/jobs");
      if (!response.ok) return;
      const body = (await response.json()) as { jobs?: Job[] };
      setJobs(Array.isArray(body.jobs) ? body.jobs : []);
    } catch {
      /* keep prior list */
    }
  }, []);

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
      try {
        const response = await fetch("/api/wa/status");
        if (!response.ok || stop) return;
        const body = (await response.json()) as { ready?: boolean };
        let simulated = false;
        try {
          simulated = allowWaSimulate() && sessionStorage.getItem("hr-wa-simulated-link") === "1";
        } catch {
          /* ignore */
        }
        const ready = Boolean(body.ready) || simulated;
        setWaReady(ready);
        if (!ready) setChatOpen(true);
      } catch {
        if (!stop) setWaReady(false);
      }
    }
    void checkWa();
    return () => {
      stop = true;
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
        title: errorCode === "job" ? t("candidates.jobRequired") : t("candidates.moveFailed"),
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
    sileo.success({
      title: t("candidates.movedTo", {
        name: current ? labelOf(current, unnamed) : t("candidates.fichaFallback"),
        column,
      }),
    });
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

  function closeFicha() {
    setFichaId(null);
  }

  function closeDiscard(open: boolean) {
    setDiscardOpen(open);
    if (!open) pending.current = null;
  }

  function closeChat() {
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
      <div className={`desk${chatOpen || chatPresent ? " desk-chat-open" : ""}`}>
      <div>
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
        <KanbanBoardProvider>
          <KanbanBoard className="board items-stretch">
            {boardColumns.map((column) => {
              const copy = statusCopy(column.id);
              return (
              <BoardColumn
                key={column.id}
                column={{ ...column, label: copy.label, subtitle: copy.subtitle, description: copy.description }}
                candidates={candidates.filter((item) =>
                  (column.statuses as readonly Status[]).includes(item.status),
                )}
                unnamed={unnamed}
                viewFicha={t("candidates.viewFicha")}
                openFichaLabel={(name) => t("candidates.openFicha", { name })}
                onOpen={toggleChat}
                onOpenFicha={(id) => setFichaId(id)}
                onMove={requestMove}
                onDragActivity={noteDragActivity}
              />
              );
            })}
            <KanbanBoardExtraMargin />
          </KanbanBoard>
        </KanbanBoardProvider>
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
          className="dialog dialog-candidate flex min-h-0 max-h-[min(84vh,40rem)] flex-col gap-3 overflow-hidden sm:max-w-xl"
          showCloseButton={false}
          aria-describedby={undefined}
        >
          <DialogHeader>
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
          <Stage show={Boolean(detail) && detailPhase === "ready"} className="dialog-candidate-body">
            {detail ? (
              <FichaBody
                detail={detail}
                unnamed={unnamed}
                statusLabel={statusCopy(detail.status).label}
                statusTitle={statusCopy(detail.status).description}
                cvLabel={t("ficha.cv")}
                cvDownload={t("ficha.cvDownload")}
                cvNotReady={t("ficha.cvNotReady")}
                jobs={jobs}
                jobLabel={t("ficha.job")}
                jobNone={t("ficha.jobNone")}
                moveStatusLabel={t("ficha.moveStatus")}
                statusCopy={statusCopy}
                jobBusy={jobBusy}
                onAssignJob={(jobId) => void assignJob(detail.id, jobId)}
                onMoveStatus={(status) => requestMove(detail.id, status)}
              />
            ) : null}
          </Stage>
          <DialogFooter className="mt-0 shrink-0">
            <Button type="button" variant="outline" data-action="close-ficha" autoFocus onClick={closeFicha}>
              {t("common.close")}
            </Button>
          </DialogFooter>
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

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="dialog dialog-invite sm:max-w-md" showCloseButton={false} data-dialog="invite">
          <form
            className="contents"
            onSubmit={(event) => {
              event.preventDefault();
              const phone = String(new FormData(event.currentTarget).get("phone") ?? "");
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
                <Input
                  name="phone"
                  data-field="invite-phone"
                  inputMode="tel"
                  autoComplete="tel"
                  spellCheck={false}
                  required
                  autoFocus
                  placeholder={t("invite.phonePlaceholder")}
                />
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
          className={cn(kanbanBoardColumnClassNames, "column", "h-full")}
          data-status={column.id}
        >
          <div className="flex items-center justify-between gap-2 px-2 py-1">
            <Skeleton className="h-4 w-28 shrink-0 rounded-md" />
            <Skeleton className="h-4 w-6 shrink-0 rounded-md" />
          </div>
          <div className="column-cards flex min-h-0 flex-grow flex-col gap-2 overflow-y-auto px-2 py-1">
            <Skeleton className="card h-[4.75rem] w-full shrink-0 rounded-lg" />
            <Skeleton className="card h-[4.75rem] w-full shrink-0 rounded-lg" />
            <Skeleton className="min-h-8 w-full flex-1 rounded-lg" />
          </div>
        </section>
      ))}
    </div>
  );
}

function BoardColumn({
  column,
  candidates,
  unnamed,
  viewFicha,
  openFichaLabel,
  onOpen,
  onOpenFicha,
  onMove,
  onDragActivity,
}: {
  column: BoardColumnDef;
  candidates: Candidate[];
  unnamed: string;
  viewFicha: string;
  openFichaLabel: (name: string) => string;
  onOpen: (id: string) => void;
  onOpenFicha: (id: string) => void;
  onMove: (id: string, status: Status) => void;
  onDragActivity: (active: boolean) => void;
}) {
  if (column.kind === "outcomes") {
    return (
      <OutcomesColumn
        column={column}
        candidates={candidates}
        unnamed={unnamed}
        viewFicha={viewFicha}
        openFichaLabel={openFichaLabel}
        onOpen={onOpen}
        onOpenFicha={onOpenFicha}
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
              unnamed={unnamed}
              viewFicha={viewFicha}
              openFichaLabel={openFichaLabel}
              onOpen={onOpen}
              onOpenFicha={onOpenFicha}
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
  unnamed,
  viewFicha,
  openFichaLabel,
  onOpen,
  onOpenFicha,
  onMove,
  onDragActivity,
}: {
  column: Extract<BoardColumnDef, { kind: "outcomes" }>;
  candidates: Candidate[];
  unnamed: string;
  viewFicha: string;
  openFichaLabel: (name: string) => string;
  onOpen: (id: string) => void;
  onOpenFicha: (id: string) => void;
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
      aria-label={column.label}
      data-status={column.id}
      onDropOverColumn={() => {
        /* Drop onto a Hired / Rejected / On Hold lane instead. */
      }}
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
            unnamed={unnamed}
            viewFicha={viewFicha}
            openFichaLabel={openFichaLabel}
            onOpen={onOpen}
            onOpenFicha={onOpenFicha}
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
  unnamed,
  viewFicha,
  openFichaLabel,
  onOpen,
  onOpenFicha,
  onMove,
  onDragActivity,
}: {
  status: Status;
  label: string;
  subtitle?: string;
  description: string;
  color: NonNullable<ReturnType<typeof statusColumn>>["color"];
  candidates: Candidate[];
  unnamed: string;
  viewFicha: string;
  openFichaLabel: (name: string) => string;
  onOpen: (id: string) => void;
  onOpenFicha: (id: string) => void;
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
              unnamed={unnamed}
              viewFicha={viewFicha}
              openFichaLabel={openFichaLabel}
              onOpen={onOpen}
              onOpenFicha={onOpenFicha}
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
  unnamed,
  viewFicha,
  openFichaLabel,
  onOpen,
  onOpenFicha,
  onDragActivity,
}: {
  candidate: Candidate;
  showStatusChip?: boolean;
  unnamed: string;
  viewFicha: string;
  openFichaLabel: (name: string) => string;
  onOpen: (id: string) => void;
  onOpenFicha: (id: string) => void;
  onDragActivity: (active: boolean) => void;
}) {
  const statusCopy = useStatusCopy();
  const payload: CardPayload = { id: candidate.id, status: candidate.status };
  const name = labelOf(candidate, unnamed);
  const base = statusColumn(candidate.status);
  const meta = base ? { ...base, ...statusCopy(candidate.status) } : undefined;

  function onCardClick() {
    onOpen(candidate.id);
  }

  function onFichaControlClick(event: SyntheticEvent) {
    event.stopPropagation();
    onOpenFicha(candidate.id);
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
            <KanbanBoardCardDescription>
              {candidate.summary || candidate.channel}
            </KanbanBoardCardDescription>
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
      </div>
    </KanbanBoardCard>
  );
}
