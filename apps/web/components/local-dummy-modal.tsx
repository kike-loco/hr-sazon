"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { sileo } from "sileo";
import { ALLOW_WA_SIMULATE } from "@/lib/wa-simulate";
import { announceWaReady } from "@/lib/wa-ready";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const WA_SIM_ON = ALLOW_WA_SIMULATE;
const DUMMY_PHONE = "+15550001111";
const DUMMY_INBOUND = "Hola, soy Dummy Local — interesado en el puesto.";

/**
 * Local debug modal: fake WA link, dummy candidate, inbound, auto replies.
 * Only mounts when NEXT_PUBLIC_ALLOW_WA_SIMULATE=1 (prod builds with 0 omit UI).
 */
export function LocalDummyModal() {
  const t = useTranslations("dummy");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"link" | "seed" | "inbound" | "auto" | null>(null);
  const [linked, setLinked] = useState(false);
  const [candidateId, setCandidateId] = useState<string | null>(null);
  const [autoOn, setAutoOn] = useState(false);

  useEffect(() => {
    if (!WA_SIM_ON) return;
    try {
      setLinked(sessionStorage.getItem("hr-wa-simulated-link") === "1");
    } catch {
      /* ignore */
    }
  }, [open]);

  if (!WA_SIM_ON) return null;

  async function linkWa() {
    setBusy("link");
    try {
      sessionStorage.setItem("hr-wa-simulated-link", "1");
      setLinked(true);
      announceWaReady();
      sileo.success({ title: t("linked") });
    } finally {
      setBusy(null);
    }
  }

  async function createDummyCandidate(): Promise<string | null> {
    const response = await fetch("/api/candidates", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        firstName: "Dummy",
        lastName: "Local",
        email: "dummy.local@example.com",
        phone: DUMMY_PHONE,
      }),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { candidate?: { id?: string } };
    return body.candidate?.id ?? null;
  }

  async function seedCandidate() {
    setBusy("seed");
    try {
      const id = await createDummyCandidate();
      if (!id) {
        sileo.error({ title: t("seedError") });
        return;
      }
      setCandidateId(id);
      sileo.success({ title: t("seeded") });
    } catch {
      sileo.error({ title: t("seedError") });
    } finally {
      setBusy(null);
    }
  }

  async function sendInbound() {
    setBusy("inbound");
    try {
      const response = await fetch("/api/wa/simulate", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ from: DUMMY_PHONE, text: DUMMY_INBOUND }),
      });
      if (!response.ok) {
        sileo.error({ title: t("inboundError") });
        return;
      }
      const body = (await response.json()) as { candidateId?: string };
      if (body.candidateId) setCandidateId(body.candidateId);
      sileo.success({ title: t("inboundSent") });
    } catch {
      sileo.error({ title: t("inboundError") });
    } finally {
      setBusy(null);
    }
  }

  async function enableAutoReplies() {
    setBusy("auto");
    try {
      let id = candidateId;
      if (!id) {
        id = await createDummyCandidate();
        if (!id) {
          sileo.error({ title: t("seedError") });
          return;
        }
        setCandidateId(id);
      }
      const response = await fetch(`/api/candidates/${id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ autoMode: true }),
      });
      if (!response.ok) {
        sileo.error({ title: t("autoError") });
        return;
      }
      setAutoOn(true);
      sileo.success({ title: t("autoEnabled") });
    } catch {
      sileo.error({ title: t("autoError") });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <button
        type="button"
        className="local-dummy-fab"
        data-action="open-local-dummy"
        aria-label={t("open")}
        onClick={() => setOpen(true)}
      >
        {t("fab")}
      </button>
      <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }}>
        <DialogContent className="dialog dialog-local-dummy sm:max-w-md" data-dialog="local-dummy">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
          </DialogHeader>
          <div className="local-dummy-status" data-field="dummy-status">
            <p>
              {t("waStatus")}: <strong>{linked ? t("waLinked") : t("waUnlinked")}</strong>
            </p>
            <p>
              {t("candidateStatus")}:{" "}
              <strong>{candidateId ? candidateId.slice(0, 8) : t("candidateNone")}</strong>
            </p>
            <p>
              {t("autoStatus")}: <strong>{autoOn ? t("autoOn") : t("autoOff")}</strong>
            </p>
          </div>
          <DialogFooter className="flex-col gap-2 sm:flex-col">
            <Button
              type="button"
              data-action="dummy-link-wa"
              disabled={busy !== null || linked}
              onClick={() => void linkWa()}
            >
              {t("linkWa")}
            </Button>
            <Button
              type="button"
              variant="outline"
              data-action="dummy-seed-candidate"
              disabled={busy !== null}
              onClick={() => void seedCandidate()}
            >
              {t("seedCandidate")}
            </Button>
            <Button
              type="button"
              variant="outline"
              data-action="dummy-send-inbound"
              disabled={busy !== null}
              onClick={() => void sendInbound()}
            >
              {t("sendInbound")}
            </Button>
            <Button
              type="button"
              variant="outline"
              data-action="dummy-enable-auto"
              disabled={busy !== null || autoOn}
              onClick={() => void enableAutoReplies()}
            >
              {t("enableAuto")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              data-action="close-local-dummy"
              disabled={busy !== null}
              onClick={() => setOpen(false)}
            >
              {t("close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
