"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Stage } from "@/components/stage";
import {
  SCREENING_FIELD_IDS,
  fieldLabelEs,
  LOCKED_REQUIRED_FIELDS,
} from "@sazon/screening";
import {
  hydrateJobs,
  JOB_STATUSES,
  LOCKED_REQUIRED_FIELDS as LOCKED_JOB_FIELDS,
  type Job,
  type JobStatus,
  type ScreeningFieldId,
} from "@/lib/jobs";

const OPTIONAL_FIELDS = SCREENING_FIELD_IDS.filter(
  (id) => !(LOCKED_REQUIRED_FIELDS as readonly string[]).includes(id),
);

function JobsSkeleton() {
  return (
    <div className="settings-prefills skeleton" aria-busy="true" inert aria-hidden="true">
      <div className="settings-prefill-list">
        {[0, 1, 2].map((row) => (
          <div key={row} className="settings-prefill-card">
            <p className="settings-skel-line">Job title skeleton</p>
            <p className="settings-skel-block">Job description link skeleton.</p>
            <p className="settings-skel-block">Contact and location skeleton.</p>
          </div>
        ))}
      </div>
    </div>
  );
}

const emptyForm = {
  title: "",
  jdUrl: "",
  contact: "",
  location: "",
  employmentType: "",
  notes: "",
  status: "open" as JobStatus,
  requiredFields: [...LOCKED_JOB_FIELDS] as ScreeningFieldId[],
};

/** Jobs CRUD — owned by `/jobs`. */
export function JobsManager() {
  const t = useTranslations("jobs");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const loadJobs = useCallback(async () => {
    setPhase("loading");
    try {
      const response = await fetch("/api/jobs");
      if (!response.ok) {
        setPhase("error");
        return;
      }
      const body = (await response.json()) as { jobs?: unknown };
      setJobs(hydrateJobs(body.jobs));
      setPhase("ready");
    } catch {
      setPhase("error");
    }
  }, []);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  function startEdit(row: Job) {
    setEditingId(row.id);
    setForm({
      title: row.title,
      jdUrl: row.jdUrl,
      contact: row.contact,
      location: row.location,
      employmentType: row.employmentType,
      notes: row.notes,
      status: row.status,
      requiredFields: row.requiredFields,
    });
    setNotice("");
  }

  function toggleRequired(field: ScreeningFieldId, on: boolean) {
    if ((LOCKED_JOB_FIELDS as readonly string[]).includes(field)) return;
    setForm((prev) => {
      const set = new Set(prev.requiredFields);
      if (on) set.add(field);
      else set.delete(field);
      return {
        ...prev,
        requiredFields: [...LOCKED_JOB_FIELDS, ...OPTIONAL_FIELDS.filter((id) => set.has(id))],
      };
    });
  }

  function resetForm() {
    setEditingId(null);
    setForm(emptyForm);
    setNotice("");
  }

  async function saveJob(event: React.FormEvent) {
    event.preventDefault();
    if (!form.title.trim() || !form.jdUrl.trim() || !form.contact.trim()) {
      setNotice(t("fieldsRequired"));
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(editingId ? `/api/jobs/${editingId}` : "/api/jobs", {
        method: editingId ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!response.ok) {
        setNotice(t("saveError"));
        setBusy(false);
        return;
      }
      resetForm();
      await loadJobs();
      setNotice(t("saved"));
    } catch {
      setNotice(t("saveError"));
    } finally {
      setBusy(false);
    }
  }

  async function removeJob(id: string) {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(`/api/jobs/${id}`, { method: "DELETE" });
      if (!response.ok) {
        setNotice(t("saveError"));
        return;
      }
      if (editingId === id) resetForm();
      await loadJobs();
    } catch {
      setNotice(t("saveError"));
    } finally {
      setBusy(false);
    }
  }

  function setField<K extends keyof typeof emptyForm>(key: K, value: (typeof emptyForm)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function statusLabel(status: JobStatus) {
    return t(`status.${status}`);
  }

  return (
    <>
      <Stage show={phase === "loading"}>
        <JobsSkeleton />
      </Stage>

      <Stage show={phase === "error"}>
        <p role="alert">{t("loadError")}</p>
      </Stage>

      <Stage show={phase === "ready"}>
        <section className="settings-prefills" aria-label={t("title")} data-section="jobs">
          <form className="settings-prefill-form" onSubmit={(event) => void saveJob(event)}>
            <h3 className="settings-subhead">{editingId ? t("edit") : t("add")}</h3>
            <label className="settings-field">
              <span>{t("titleField")}</span>
              <input
                value={form.title}
                onChange={(event) => setField("title", event.target.value)}
                disabled={busy}
                data-field="job-title"
                autoComplete="off"
              />
            </label>
            <label className="settings-field">
              <span>{t("jdUrl")}</span>
              <input
                type="url"
                value={form.jdUrl}
                onChange={(event) => setField("jdUrl", event.target.value)}
                disabled={busy}
                placeholder={t("jdUrlPlaceholder")}
                data-field="job-jd-url"
                autoComplete="off"
              />
            </label>
            <label className="settings-field">
              <span>{t("contact")}</span>
              <input
                value={form.contact}
                onChange={(event) => setField("contact", event.target.value)}
                disabled={busy}
                data-field="job-contact"
                autoComplete="off"
              />
            </label>
            <label className="settings-field">
              <span>{t("location")}</span>
              <input
                value={form.location}
                onChange={(event) => setField("location", event.target.value)}
                disabled={busy}
                data-field="job-location"
                autoComplete="off"
              />
            </label>
            <label className="settings-field">
              <span>{t("employmentType")}</span>
              <input
                value={form.employmentType}
                onChange={(event) => setField("employmentType", event.target.value)}
                disabled={busy}
                placeholder={t("employmentTypePlaceholder")}
                data-field="job-type"
                autoComplete="off"
              />
            </label>
            <label className="settings-field">
              <span>{t("statusLabel")}</span>
              <select
                value={form.status}
                onChange={(event) => setField("status", event.target.value as JobStatus)}
                disabled={busy}
                data-field="job-status"
              >
                {JOB_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {statusLabel(status)}
                  </option>
                ))}
              </select>
            </label>
            <label className="settings-field">
              <span>{t("notes")}</span>
              <textarea
                value={form.notes}
                onChange={(event) => setField("notes", event.target.value)}
                rows={3}
                disabled={busy}
                data-field="job-notes"
              />
            </label>
            <fieldset className="settings-field" data-field="job-required-fields">
              <legend>{t("requiredFields")}</legend>
              <p className="lede">{t("requiredFieldsHint")}</p>
              <ul className="job-required-list">
                {LOCKED_JOB_FIELDS.map((field) => (
                  <li key={field}>
                    <label>
                      <input type="checkbox" checked disabled data-required-field={field} />
                      <span>{fieldLabelEs(field)} ({t("requiredLocked")})</span>
                    </label>
                  </li>
                ))}
                {OPTIONAL_FIELDS.map((field) => {
                  const checked = form.requiredFields.includes(field);
                  return (
                    <li key={field}>
                      <label>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={busy}
                          data-required-field={field}
                          onChange={(event) => toggleRequired(field, event.target.checked)}
                        />
                        <span>{fieldLabelEs(field)}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
            <div className="settings-profile-actions">
              <Button type="submit" disabled={busy} data-action="save-job">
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

          {jobs.length === 0 ? (
            <p className="lede">{t("empty")}</p>
          ) : (
            <ul className="settings-prefill-list">
              {jobs.map((row) => (
                <li
                  key={row.id}
                  className="settings-prefill-card"
                  data-job={row.id}
                  data-job-status={row.status}
                >
                  <div className="settings-prefill-card-head">
                    <strong>{row.title}</strong>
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
                        onClick={() => void removeJob(row.id)}
                      >
                        {t("delete")}
                      </Button>
                    </div>
                  </div>
                  <p>
                    <span className="settings-prefill-locale">{t("statusLabel")}</span>
                    <span data-job-status-label={row.status}>{statusLabel(row.status)}</span>
                  </p>
                  <p>
                    <span className="settings-prefill-locale">JD</span>
                    <a href={row.jdUrl} target="_blank" rel="noreferrer">
                      {row.jdUrl}
                    </a>
                  </p>
                  <p>
                    <span className="settings-prefill-locale">{t("contact")}</span>
                    {row.contact}
                  </p>
                  {row.location.trim() ? (
                    <p>
                      <span className="settings-prefill-locale">{t("location")}</span>
                      {row.location}
                    </p>
                  ) : null}
                  {row.employmentType.trim() ? (
                    <p>
                      <span className="settings-prefill-locale">{t("employmentType")}</span>
                      {row.employmentType}
                    </p>
                  ) : null}
                  {row.notes.trim() ? <p>{row.notes}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </Stage>
    </>
  );
}
