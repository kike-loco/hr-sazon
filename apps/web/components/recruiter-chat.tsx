"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Candidate } from "@sazon/screening";
import { IdCardIcon, XIcon } from "lucide-react";
import { CandidateAvatar } from "@/components/candidate-avatar";
import { ChatEmpty } from "@/components/chat-empty";
import { Stage, useStaged } from "@/components/stage";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarProvider,
  SidebarSeparator,
} from "@/components/ui/sidebar";
import { WaQrImage } from "@/components/wa-qr-image";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import type { ChatLocale } from "@/lib/chat-quick-replies";
import {
  fillQuickReply,
  isChatLocale,
  quickRepliesFor,
  readChatLocale,
  writeChatLocale,
} from "@/lib/chat-quick-replies";
import { isLikelyWaLid } from "@/lib/phone";
import type { Prefill } from "@/lib/prefills";
import { enterPanel, leavePanel } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { trackEvent } from "@/lib/logrocket-client";
import { startWaLinkTour } from "@/lib/wa-link-tour";
import { ALLOW_WA_SIMULATE } from "@/lib/wa-simulate";
import { announceWaReady } from "@/lib/wa-ready";
import { sileo } from "sileo";

type Health = {
  ready: boolean;
  bridge?: boolean;
  pairing?: string;
  dataUrl?: string | null;
  payload?: string | null;
};

/** Env-gated simulate UI (Vercel NEXT_PUBLIC_ALLOW_WA_SIMULATE). */
const WA_SIM_ON = ALLOW_WA_SIMULATE;

const CHAT_FLAGS: { locale: ChatLocale; flag: string; label: string }[] = [
  { locale: "es", flag: "🇪🇸", label: "Español" },
  { locale: "en", flag: "🇺🇸", label: "English" },
];

function labelOf(candidate: Candidate, unnamed: string): string {
  if (candidate.profile.fullName) return candidate.profile.fullName;
  const phone = candidate.phone?.trim();
  if (phone && !isLikelyWaLid(phone)) return phone;
  return unnamed;
}

function messageId(message: Candidate["messages"][number] & { key: string }) {
  return message.key;
}

function shortChipLabel(text: string, max = 42): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  if (oneLine.length <= max) return oneLine;
  return `${oneLine.slice(0, max - 1).trimEnd()}…`;
}

export function RecruiterChat({
  candidates,
  open,
  openId,
  phase,
  onClose,
  onOpenFicha,
  onRefresh,
  onWaLinked,
  onPresenceChange,
}: {
  candidates: Candidate[];
  open: boolean;
  openId: string | null;
  phase: "loading" | "error" | "ready";
  onClose: () => void;
  onOpenFicha: (id: string) => void;
  onRefresh: () => void;
  onWaLinked?: () => void;
  /** True while the panel is mounted (including exit animation). */
  onPresenceChange?: (present: boolean) => void;
}) {
  const t = useTranslations("chat");
  const tCommon = useTranslations("common");
  const tCandidates = useTranslations("candidates");
  const tWa = useTranslations("waTour");
  const tNav = useTranslations("nav");
  const unnamed = tCommon("unnamed");
  const appLocale = useLocale();
  const defaultChatLocale: ChatLocale = isChatLocale(appLocale) ? appLocale : "es";

  const [picked, setPicked] = useState("");
  const [local, setLocal] = useState<Candidate | null>(null);
  const [sendPhase, setSendPhase] = useState<"idle" | "loading" | "error">("idle");
  const [health, setHealth] = useState<Health>({
    ready: false,
    bridge: false,
    dataUrl: null,
    payload: null,
  });
  const [waPhase, setWaPhase] = useState<"loading" | "ready">("loading");
  const [simulated, setSimulated] = useState(false);
  const [qrKind, setQrKind] = useState<"real" | "waiting" | "dummy">("dummy");
  const [statusTick, setStatusTick] = useState(0);
  const [present, setPresent] = useState(open);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const [draft, setDraft] = useState("");
  const [chatLocale, setChatLocale] = useState<ChatLocale>("es");
  const [prefills, setPrefills] = useState<Prefill[] | null>(null);
  const [recruiterName, setRecruiterName] = useState("");
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoWarnOpen, setAutoWarnOpen] = useState(false);
  const [organizationId, setOrganizationId] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const tourRef = useRef<{ destroy: () => void } | null>(null);

  useEffect(() => {
    let stop = false;
    void fetch("/api/prefills")
      .then(async (response) => {
        if (!response.ok || stop) return;
        const body = (await response.json()) as { prefills?: Prefill[] };
        if (!stop) setPrefills(Array.isArray(body.prefills) ? body.prefills : []);
      })
      .catch(() => {
        if (!stop) setPrefills([]);
      });
    void fetch("/api/session")
      .then(async (response) => {
        if (!response.ok || stop) return;
        const body = (await response.json()) as { name?: string; organizationId?: string };
        if (stop) return;
        setRecruiterName(typeof body.name === "string" ? body.name : "");
        setOrganizationId(typeof body.organizationId === "string" ? body.organizationId : "");
      })
      .catch(() => {
        /* ignore — placeholders stay empty */
      });
    return () => {
      stop = true;
    };
  }, []);

  useEffect(() => {
    if (open) setPresent(true);
  }, [open]);

  useEffect(() => {
    onPresenceChange?.(present);
  }, [present, onPresenceChange]);

  useLayoutEffect(() => {
    if (!panel || !present) return;
    if (open) {
      void enterPanel(panel);
      return;
    }
    let cancelled = false;
    void leavePanel(panel).then(() => {
      if (!cancelled) setPresent(false);
    });
    return () => {
      cancelled = true;
    };
  }, [open, present, panel]);

  useEffect(() => {
    if (!WA_SIM_ON) return;
    try {
      setSimulated(sessionStorage.getItem("hr-wa-simulated-link") === "1");
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const controller = new AbortController();
        const abortTimer = window.setTimeout(() => controller.abort(), 12_000);
        const response = await fetch("/api/wa/status", {
          cache: "no-store",
          credentials: "same-origin",
          signal: controller.signal,
        });
        window.clearTimeout(abortTimer);
        if (stop) return;
        if (!response.ok) {
          setHealth({ ready: false, bridge: false, dataUrl: null, payload: null });
          setWaPhase("ready");
          return;
        }
        const body = (await response.json()) as Health;
        setHealth({
          ready: Boolean(body.ready),
          bridge: body.bridge === true,
          pairing: body.pairing,
          dataUrl:
            typeof body.dataUrl === "string" && body.dataUrl.startsWith("data:image/")
              ? body.dataUrl
              : null,
          payload:
            typeof body.payload === "string" && body.payload.startsWith("2@")
              ? body.payload
              : null,
        });
        setWaPhase("ready");
      } catch {
        if (!stop) {
          setHealth({ ready: false, bridge: false, dataUrl: null, payload: null });
          setWaPhase("ready");
        }
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), 4000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [statusTick]);

  const linked = health.ready || (WA_SIM_ON && simulated);

  useEffect(() => {
    if (!open || waPhase !== "ready" || linked) {
      tourRef.current?.destroy();
      tourRef.current = null;
      return;
    }
    let cancelled = false;
    let attempts = 0;
    function tryStart() {
      if (cancelled) return;
      const surface = document.querySelector("#wa-qr [data-qr-surface]");
      if (!surface) {
        if (attempts < 40) {
          attempts += 1;
          window.setTimeout(tryStart, 50);
        }
        return;
      }
      tourRef.current?.destroy();
      tourRef.current = startWaLinkTour({
        title: tWa("title"),
        description: tWa("description"),
      });
    }
    tryStart();
    return () => {
      cancelled = true;
      tourRef.current?.destroy();
      tourRef.current = null;
    };
  }, [open, waPhase, linked, qrKind, tWa]);

  useEffect(() => {
    if (!openId) {
      setPicked("");
      setLocal(null);
      setDraft("");
      setChatLocale(defaultChatLocale);
      return;
    }
    setPicked(openId);
    setLocal(null);
    setSendPhase("idle");
    setDraft("");
    setChatLocale(readChatLocale(openId, defaultChatLocale));
  }, [openId, defaultChatLocale]);

  function setConversationLocale(next: ChatLocale) {
    setChatLocale(next);
    if (picked) writeChatLocale(picked, next);
  }

  async function toggleAutoMode(next: boolean) {
    if (!selected || autoBusy) return;
    setAutoBusy(true);
    try {
      const res = await fetch(`/api/candidates/${selected.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ autoMode: next }),
      });
      if (!res.ok) {
        sileo.error({ title: t("autoFailed") });
        return;
      }
      const body = (await res.json()) as { candidate?: Candidate };
      if (body.candidate) setLocal(body.candidate);
      trackEvent("auto_mode_toggled", { id: selected.id, enabled: next });
      if (next) sileo.success({ title: t("autoEnabled") });
      onRefresh();
    } catch {
      sileo.error({ title: t("autoFailed") });
    } finally {
      setAutoBusy(false);
      setAutoWarnOpen(false);
    }
  }

  function onAutoSwitchChange(checked: boolean) {
    if (!selected || autoBusy) return;
    if (checked) {
      setAutoWarnOpen(true);
      return;
    }
    void toggleAutoMode(false);
  }

  const onQrKind = useCallback((kind: "real" | "waiting" | "dummy") => {
    setQrKind(kind);
  }, []);

  useEffect(() => {
    if (!health.ready) return;
    onWaLinked?.();
    onRefresh();
  }, [health.ready, onWaLinked, onRefresh]);

  const listed = candidates.find((item) => item.id === picked);
  const selected = local && local.id === picked && (!listed || local.updatedAt >= listed.updatedAt)
    ? local
    : listed ?? null;
  const messages = (selected?.messages ?? [])
    .filter((message) => !message.revoked)
    .map((message, index) => ({ ...message, key: `${message.role}:${message.at}:${index}:${message.body}` }));
  const rows = useStaged(messages, messageId);
  const pending = (selected?.waOutbox?.length ?? 0) > 0;
  const noPhone = Boolean(selected && !selected.phone);
  const statusTone = linked && selected ? selected.status : null;
  /** Conversation language only — not app UI locale. Prefills store when loaded. */
  const quickReplies = statusTone
    ? quickRepliesFor(statusTone, chatLocale, prefills)
    : [];
  const canCompose =
    Boolean(selected) && !noPhone && sendPhase !== "loading" && (health.ready || (WA_SIM_ON && simulated));

  function insertQuickReply(template: string) {
    if (!canCompose || !selected) return;
    const text = fillQuickReply(template, {
      candidateName: selected.profile.fullName || selected.phone || "",
      recruiterName,
      organization: organizationId,
      candidatePhone: selected.phone || "",
      status: selected.status,
    });
    setDraft(text);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(text.length, text.length);
    });
  }

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const text = draft.trim();
    if (!text) return;
    setSendPhase("loading");
    try {
      const response = await fetch(`/api/candidates/${selected.id}/whatsapp`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const body = (await response.json()) as {
        error?: string;
        pending?: boolean;
        sent?: boolean;
        candidate?: Candidate;
      };
      if (!response.ok || !body.candidate) {
        setSendPhase("error");
        sileo.error({
          title: body.error === "phone" ? t("noWaPhone") : t("sendFailed"),
        });
        return;
      }
      setLocal(body.candidate);
      if (body.pending || body.sent === false) {
        setSendPhase("idle");
        sileo.error({
          title: health.ready ? t("sendQueued") : t("pendingQr"),
        });
        onRefresh();
        return;
      }
      setDraft("");
      setSendPhase("idle");
      onRefresh();
    } catch {
      setSendPhase("error");
      sileo.error({ title: t("sendFailed") });
    }
  }

  if (!present) return null;

  const selectedName = selected ? labelOf(selected, unnamed) : "";

  return (
    <aside
      ref={setPanel}
      className="side"
      data-status={statusTone ?? undefined}
      data-panel="recruiter-chat"
      data-chat-locale={selected ? chatLocale : undefined}
      aria-label={t("title")}
      aria-hidden={!open}
      inert={!open ? true : undefined}
    >
      {/* Nested provider + collapsible=none: in-flow docked pane (not variant=floating / fixed overlay). */}
      <SidebarProvider
        className="side-chat-provider contents"
        style={{ "--sidebar-width": "100%" } as React.CSSProperties}
        defaultOpen
      >
        <Sidebar
          side="right"
          variant="sidebar"
          collapsible="none"
          className="side-chat-sidebar h-full w-full max-w-none border-0 bg-sidebar text-sidebar-foreground"
        >
          <SidebarHeader className="side-chat-head gap-1 border-b border-sidebar-border px-3 py-3">
            <div className="side-chat-title-row">
              <h2 className="side-chat-heading min-w-0 text-base font-semibold tracking-tight">
                {selected ? (
                  <div className="side-chat-identity-wrap">
                    <button
                      type="button"
                      className="side-chat-identity"
                      onClick={() => onOpenFicha(selected.id)}
                      aria-label={tCandidates("openFicha", { name: selectedName })}
                      data-action="open-ficha"
                    >
                      <CandidateAvatar
                        id={selected.id}
                        name={selected.profile.fullName}
                        phone={selected.phone}
                        gender={selected.profile.gender}
                        size="sm"
                        className="side-chat-avatar"
                      />
                      <span className="truncate">{selectedName}</span>
                    </button>
                    <div
                      className="side-chat-lang"
                      role="group"
                      aria-label={tNav("language")}
                      data-control="chat-locale"
                    >
                      {CHAT_FLAGS.map((item) => {
                        const active = chatLocale === item.locale;
                        return (
                          <button
                            key={item.locale}
                            type="button"
                            className={cn("side-chat-lang-btn", active && "is-active")}
                            aria-pressed={active}
                            aria-label={item.label}
                            title={item.label}
                            data-chat-locale={item.locale}
                            onClick={() => setConversationLocale(item.locale)}
                          >
                            <span aria-hidden="true">{item.flag}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <span className="inline-flex min-w-0 items-center gap-2 truncate">
                    <WhatsAppIcon brand className="side-chat-wa-mark" />
                    <span className="truncate">{t("title")}</span>
                  </span>
                )}
              </h2>
              <div className="side-chat-title-actions">
                {selected && (linked || WA_SIM_ON) ? (
                  <label
                    className="side-chat-auto"
                    data-control="auto-mode"
                    data-sim={WA_SIM_ON ? "1" : "0"}
                    title={selected.autoMode ? t("autoOn") : t("autoOff")}
                  >
                    <span className="side-chat-auto-label">{t("auto")}</span>
                    <Switch
                      checked={Boolean(selected.autoMode)}
                      disabled={autoBusy}
                      aria-label={t("auto")}
                      data-action="toggle-auto"
                      onCheckedChange={onAutoSwitchChange}
                    />
                  </label>
                ) : null}
                {linked ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="side-chat-close"
                  aria-label={t("closeChat")}
                  data-action="close-chat"
                  onClick={onClose}
                >
                  <XIcon className="h-4 w-4" aria-hidden="true" />
                </Button>
                ) : null}
              </div>
            </div>
            {selected ? (
              <Button
                type="button"
                className="side-chat-ficha-row"
                data-action="view-ficha"
                aria-label={tCandidates("viewFicha")}
                onClick={() => onOpenFicha(selected.id)}
              >
                <IdCardIcon className="h-4 w-4" aria-hidden="true" />
                {t("ficha")}
              </Button>
            ) : null}
            {linked && !selected ? (
              <p className="lede text-sidebar-foreground/70">{t("pickCandidate")}</p>
            ) : !linked ? (
              <p className="lede text-sidebar-foreground/70">{t("linkToWrite")}</p>
            ) : null}
          </SidebarHeader>

          <SidebarContent className="side-chat-body gap-0 p-0">
            {!linked && waPhase === "ready" ? (
              <div id="wa-qr" className="qr-box side-qr" data-panel="wa-qr">
                <p className="qr-lead">
                  <WhatsAppIcon brand className="qr-lead-wa" />
                  {t("firstStep")}
                </p>
                <WaQrImage
                  tryReal={Boolean(health.bridge) && !health.ready}
                  offline={!health.bridge}
                  dataUrl={health.dataUrl}
                  payload={health.payload}
                  onKind={onQrKind}
                />
                <p className="qr-help">
                  {qrKind === "real"
                    ? t("scanQrSteps")
                    : health.bridge === false
                      ? t("noBridge")
                      : t("bridgeNoQr")}
                </p>
                {health.bridge === false ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    data-action="retry-wa-bridge"
                    onClick={() => setStatusTick((n) => n + 1)}
                  >
                    {t("retryBridge")}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  className="w-full"
                  data-action="open-whatsapp"
                  onClick={() => {
                    const mobile = typeof navigator !== "undefined"
                      && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
                    window.open(
                      mobile ? "https://api.whatsapp.com/" : "https://web.whatsapp.com",
                      "_blank",
                      "noopener,noreferrer",
                    );
                  }}
                >
                  {t("openWhatsApp")}
                </Button>
                {WA_SIM_ON ? (
                  <button
                    type="button"
                    className="primary qr-simulate"
                    data-action="simulate-wa-link"
                    onClick={() => {
                      try {
                        sessionStorage.setItem("hr-wa-simulated-link", "1");
                      } catch {
                        /* ignore */
                      }
                      tourRef.current?.destroy();
                      tourRef.current = null;
                      setSimulated(true);
                      announceWaReady();
                      onWaLinked?.();
                    }}
                  >
                    {appLocale === "es"
                      ? "Simular vínculo completado"
                      : "Simulate completed link"}
                  </button>
                ) : null}
              </div>
            ) : null}

            {linked ? (
              <div className="side-thread" aria-live="polite">
                <Stage show={phase === "loading"} className="side-skeleton">
                  <div className="skeleton side-chat-skeleton" aria-busy="true" inert aria-hidden="true">
                    <Skeleton className="side-skel-bubble side-skel-bubble-in" />
                    <Skeleton className="side-skel-bubble side-skel-bubble-out" />
                    <Skeleton className="side-skel-bubble side-skel-bubble-in" />
                  </div>
                </Stage>
                <Stage show={phase === "error"}>
                  <p role="alert">{t("loadError")}</p>
                </Stage>
                <Stage show={phase === "ready" && !selected} className="side-thread-empty">
                  <ChatEmpty icon={WhatsAppIcon}>{t("pickOnBoard")}</ChatEmpty>
                </Stage>
                <Stage show={phase === "ready" && Boolean(selected) && messages.length === 0 && !pending} className="side-thread-empty">
                  <ChatEmpty icon={WhatsAppIcon}>{t("noThreads")}</ChatEmpty>
                </Stage>
                {phase === "ready" ? rows.map((row) => (
                  <Stage
                    key={row.id}
                    show={row.show}
                    className={`bubble ${row.item.role}`}
                  >
                    {row.item.body}
                  </Stage>
                )) : null}
                <Stage show={phase === "ready" && pending}>
                  <p data-notice="wa-pending">
                    {health.ready ? t("sendQueued") : t("pendingQr")}
                  </p>
                </Stage>
              </div>
            ) : null}
          </SidebarContent>

          {linked ? (
            <>
              <SidebarSeparator className="mx-0" />
              <SidebarFooter className="side-chat-foot gap-2 px-3 py-3">
                <Stage show={noPhone}><p>{t("noWaPhone")}</p></Stage>
                {selected && quickReplies.length > 0 ? (
                  <div
                    className="side-quick-replies"
                    role="group"
                    aria-label={t("quickReplies")}
                    data-chat-locale={chatLocale}
                  >
                    {quickReplies.map((reply) => (
                      <button
                        key={reply}
                        type="button"
                        className="side-quick-chip"
                        title={reply}
                        disabled={!canCompose}
                        onClick={() => insertQuickReply(reply)}
                      >
                        {shortChipLabel(reply)}
                      </button>
                    ))}
                  </div>
                ) : null}
                <form className="composer" aria-busy={sendPhase === "loading"} onSubmit={(event) => void send(event)}>
                  <input
                    ref={inputRef}
                    name="text"
                    aria-label={t("message")}
                    data-field="message"
                    autoComplete="off"
                    required
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    disabled={!canCompose}
                    placeholder={t("placeholder")}
                  />
                  <button
                    className="primary"
                    type="submit"
                    data-action="send"
                    disabled={!canCompose || !draft.trim()}
                  >
                    {tCommon("send")}
                  </button>
                </form>
              </SidebarFooter>
            </>
          ) : null}
        </Sidebar>
      </SidebarProvider>

      <AlertDialog
        open={autoWarnOpen}
        onOpenChange={(open) => {
          if (!autoBusy) setAutoWarnOpen(open);
        }}
      >
        <AlertDialogContent data-dialog="auto-mode-warn" size="default">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("autoWarnTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("autoWarnBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-action="cancel-auto-mode" disabled={autoBusy}>
              {t("autoWarnCancel")}
            </AlertDialogCancel>
            <Button
              type="button"
              data-action="confirm-auto-mode"
              disabled={autoBusy}
              onClick={() => void toggleAutoMode(true)}
            >
              {t("autoWarnConfirm")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </aside>
  );
}
