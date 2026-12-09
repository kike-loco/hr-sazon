"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { STATUSES, type Status } from "@sazon/screening";
import { Button } from "@/components/ui/button";
import { Stage } from "@/components/stage";
import { PREFILL_PLACEHOLDERS } from "@/lib/prefill-placeholders";
import type { Prefill } from "@/lib/prefills";
import { useStatusCopy } from "@/hooks/use-status-copy";

function PrefillsSkeleton() {
  return (
    <div className="settings-prefills skeleton" aria-busy="true" inert aria-hidden="true">
      <p className="lede settings-prefills-lede">
        Prefill messages description placeholder long enough to match spacing.
      </p>
      <ul className="settings-placeholders" aria-hidden="true">
        {PREFILL_PLACEHOLDERS.map((item) => (
          <li key={item.key}>
            <code>{item.example}</code>
            <span>placeholder hint</span>
          </li>
        ))}
      </ul>
      <div className="settings-prefill-list">
        {[0, 1, 2].map((row) => (
          <div key={row} className="settings-prefill-card">
            <p className="settings-skel-line">Status · EN / ES</p>
            <p className="settings-skel-block">Message body skeleton line one.</p>
            <p className="settings-skel-block">Message body skeleton line two.</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Prefills CRUD — owned by `/prefills` (not Settings). */
export function PrefillsManager() {
  const t = useTranslations("prefills");
  const statusCopy = useStatusCopy();
  const [prefills, setPrefills] = useState<Prefill[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [formStatus, setFormStatus] = useState<Status>("sourcing");
  const [formEn, setFormEn] = useState("");
  const [formEs, setFormEs] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const loadPrefills = useCallback(async () => {
    setPhase("loading");
    try {
      const response = await fetch("/api/prefills");
      if (!response.ok) {
        setPhase("error");
        return;
      }
      const body = (await response.json()) as { prefills?: Prefill[] };
      setPrefills(Array.isArray(body.prefills) ? body.prefills : []);
      setPhase("ready");
    } catch {
      setPhase("error");
    }
  }, []);

  useEffect(() => {
    void loadPrefills();
  }, [loadPrefills]);

  function startEdit(row: Prefill) {
    setEditingId(row.id);
    setFormStatus(row.status);
    setFormEn(row.textEn);
    setFormEs(row.textEs);
    setNotice("");
  }

  function resetForm() {
    setEditingId(null);
    setFormStatus("sourcing");
    setFormEn("");
    setFormEs("");
    setNotice("");
  }

  async function savePrefill(event: React.FormEvent) {
    event.preventDefault();
    if (!formEn.trim() && !formEs.trim()) {
      setNotice(t("textRequired"));
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const payload = { status: formStatus, textEn: formEn, textEs: formEs };
      const response = await fetch(
        editingId ? `/api/prefills/${editingId}` : "/api/prefills",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (!response.ok) {
        setNotice(t("saveError"));
        setBusy(false);
        return;
      }
      resetForm();
      await loadPrefills();
      setNotice(t("saved"));
    } catch {
      setNotice(t("saveError"));
    } finally {
      setBusy(false);
    }
  }

  async function removePrefill(id: string) {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(`/api/prefills/${id}`, { method: "DELETE" });
      if (!response.ok) {
        setNotice(t("saveError"));
        return;
      }
      if (editingId === id) resetForm();
      await loadPrefills();
    } catch {
      setNotice(t("saveError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Stage show={phase === "loading"}>
        <PrefillsSkeleton />
      </Stage>

      <Stage show={phase === "error"}>
        <p role="alert">{t("loadError")}</p>
      </Stage>

      <Stage show={phase === "ready"}>
        <section className="settings-prefills" aria-label={t("title")}>
          <div className="settings-placeholders-block">
            <h3 className="settings-subhead">{t("placeholdersTitle")}</h3>
            <ul className="settings-placeholders">
              {PREFILL_PLACEHOLDERS.map((item) => (
                <li key={item.key}>
                  <code>{item.example}</code>
                  <span>{t(item.descriptionKey)}</span>
                </li>
              ))}
            </ul>
          </div>

          <form className="settings-prefill-form" onSubmit={(event) => void savePrefill(event)}>
            <h3 className="settings-subhead">{editingId ? t("edit") : t("add")}</h3>
            <label className="settings-field">
              <span>{t("status")}</span>
              <select
                value={formStatus}
                onChange={(event) => setFormStatus(event.target.value as Status)}
                disabled={busy}
              >
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {statusCopy(status).label}
                  </option>
                ))}
              </select>
            </label>
            <label className="settings-field">
              <span>{t("textEs")}</span>
              <textarea
                value={formEs}
                onChange={(event) => setFormEs(event.target.value)}
                rows={3}
                disabled={busy}
                placeholder={t("textPlaceholder")}
              />
            </label>
            <label className="settings-field">
              <span>{t("textEn")}</span>
              <textarea
                value={formEn}
                onChange={(event) => setFormEn(event.target.value)}
                rows={3}
                disabled={busy}
                placeholder={t("textPlaceholder")}
              />
            </label>
            <div className="settings-profile-actions">
              <Button type="submit" disabled={busy}>
                {editingId ? t("update") : t("create")}
              </Button>
              {editingId ? (
                <Button type="button" variant="ghost" disabled={busy} onClick={resetForm}>
                  {t("cancel")}
                </Button>
              ) : null}
              {notice ? (
                <p className="settings-inline-notice" role="status">
                  {notice}
                </p>
              ) : null}
            </div>
          </form>

          {prefills.length === 0 ? (
            <p className="lede">{t("empty")}</p>
          ) : (
            <ul className="settings-prefill-list">
              {prefills.map((row) => (
                <li key={row.id} className="settings-prefill-card">
                  <div className="settings-prefill-card-head">
                    <strong>{statusCopy(row.status).label}</strong>
                    <div className="settings-prefill-card-actions">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => startEdit(row)}
                      >
                        {t("edit")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void removePrefill(row.id)}
                      >
                        {t("delete")}
                      </Button>
                    </div>
                  </div>
                  {row.textEs.trim() ? (
                    <p>
                      <span className="settings-prefill-locale">ES</span>
                      {row.textEs}
                    </p>
                  ) : null}
                  {row.textEn.trim() ? (
                    <p>
                      <span className="settings-prefill-locale">EN</span>
                      {row.textEn}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </Stage>
    </>
  );
}
