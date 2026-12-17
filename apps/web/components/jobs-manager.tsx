"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAtomValue } from "jotai";
import { useTranslations } from "next-intl";
import { sileo } from "sileo";
import { Button } from "@/components/ui/button";
import { Stage } from "@/components/stage";
import {
  LOCKED_REQUIRED_FIELDS,
  SCREENING_FIELD_IDS,
} from "@sazon/screening";
import {
  EMPLOYMENT_TYPES,
  hydrateJobs,
  jobFormIssues,
  JOB_STATUSES,
  LOCKED_REQUIRED_FIELDS as LOCKED_JOB_FIELDS,
  normalizeEmploymentType,
  type EmploymentType,
  type Job,
  type JobFormField,
  type JobFormIssue,
  type JobStatus,
  type ScreeningFieldId,
} from "@/lib/jobs";
import { jobsListAtom } from "@/lib/jobs-atoms";

const OPTIONAL_FIELDS = SCREENING_FIELD_IDS.filter(
  (id) => !(LOCKED_REQUIRED_FIELDS as readonly string[]).includes(id),
);

function JobsSkeleton() {
  return (
    <div className="jobs-board skeleton" aria-busy="true" inert aria-hidden="true">
      <div className="jobs-grid">
        {[0, 1, 2].map((row) => (
          <div key={row} className="jobs-card">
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
  employmentType: "" as EmploymentType | "",
  notes: "",
  status: "open" as JobStatus,
  requiredFields: [...LOCKED_JOB_FIELDS] as ScreeningFieldId[],
};

const JOB_FIELD_SELECTOR: Record<JobFormField, string> = {
  title: '[data-field="job-title"]',
  jdUrl: '[data-field="job-jd-url"]',
  contact: '[data-field="job-contact"]',
};

function issueMessage(
  issue: JobFormIssue,
  t: ReturnType<typeof useTranslations<"jobs">>,
): string {
  if (issue.field === "title") return t("fieldErrorTitle");
  if (issue.field === "contact") return t("fieldErrorContact");
  return issue.code === "invalid" ? t("fieldErrorJdInvalid") : t("fieldErrorJdMissing");
}

function jdLabel(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.host + parsed.pathname.replace(/\/$/, "");
  } catch {
    return url;
  }
}

/** Jobs CRUD — owned by `/jobs`. */
export function JobsManager() {
  const t = useTranslations("jobs");
  const [jobs, setJobs] = useState<Job[]>([]);
  const subscribedJobs = useAtomValue(jobsListAtom);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [formAlert, setFormAlert] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<JobFormField, string>>>({});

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

  useEffect(() => {
    if (subscribedJobs.length > 0) {
      setJobs(subscribedJobs);
      setPhase("ready");
    }
  }, [subscribedJobs]);

  function clearFormFeedback() {
    setNotice("");
    setFormAlert("");
    setFieldErrors({});
  }

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm);
    setComposerOpen(true);
    clearFormFeedback();
  }

  function startEdit(row: Job) {
    setEditingId(row.id);
    setComposerOpen(true);
    setForm({
      title: row.title,
      jdUrl: row.jdUrl,
      contact: row.contact,
      location: row.location,
      employmentType: normalizeEmploymentType(row.employmentType),
      notes: row.notes,
      status: row.status,
      requiredFields: row.requiredFields,
    });
    clearFormFeedback();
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
    setComposerOpen(false);
    clearFormFeedback();
  }

  function showFormIssues(issues: JobFormIssue[]) {
    const nextErrors: Partial<Record<JobFormField, string>> = {};
    for (const issue of issues) {
      nextErrors[issue.field] = issueMessage(issue, t);
    }
    const summary = issues.map((issue) => issueMessage(issue, t)).join(" ");
    const title = editingId ? t("updateBlockedTitle") : t("addBlockedTitle");
    setFieldErrors(nextErrors);
    setFormAlert(`${title}. ${summary}`);
    setNotice("");
    sileo.error({ title, description: summary });
    const first = issues[0];
    if (first) {
      const selector = JOB_FIELD_SELECTOR[first.field];
      queueMicrotask(() => {
        const el = document.querySelector<HTMLInputElement>(selector);
        el?.focus();
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    }
  }

  async function saveJob(event: React.FormEvent) {
    event.preventDefault();
    const issues = jobFormIssues(form);
    if (issues.length) {
      showFormIssues(issues);
      return;
    }
    setBusy(true);
    clearFormFeedback();
    try {
      const response = await fetch(editingId ? `/api/jobs/${editingId}` : "/api/jobs", {
        method: editingId ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!response.ok) {
        const saveError = t("saveError");
        setFormAlert(saveError);
        setNotice(saveError);
        sileo.error({ title: saveError });
        setBusy(false);
        return;
      }
      const saved = t("saved");
      resetForm();
      await loadJobs();
      setNotice(saved);
      sileo.success({ title: saved });
    } catch {
      const saveError = t("saveError");
      setFormAlert(saveError);
      setNotice(saveError);
      sileo.error({ title: saveError });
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
        const saveError = t("saveError");
        setNotice(saveError);
        sileo.error({ title: saveError });
        return;
      }
      if (editingId === id) resetForm();
      await loadJobs();
    } catch {
      const saveError = t("saveError");
      setNotice(saveError);
      sileo.error({ title: saveError });
    } finally {
      setBusy(false);
    }
  }

  function setField<K extends keyof typeof emptyForm>(key: K, value: (typeof emptyForm)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (key === "title" || key === "jdUrl" || key === "contact") {
      const field = key as JobFormField;
      setFieldErrors((prev) => {
        if (!prev[field]) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  }

  function employmentLabel(value: string) {
    const normalized = normalizeEmploymentType(value);
    return normalized ? t(`employmentTypes.${normalized}`) : "";
  }

  function statusLabel(status: JobStatus) {
    return t(`status.${status}`);
  }

  function fieldLabel(field: ScreeningFieldId) {
    return t(`fields.${field}`);
  }

  const openCount = useMemo(
    () => jobs.filter((job) => job.status === "open").length,
    [jobs],
  );

  return (
    <>
      <Stage show={phase === "loading"}>
        <JobsSkeleton />
      </Stage>

      <Stage show={phase === "error"}>
        <p role="alert">{t("loadError")}</p>
      </Stage>

      <Stage show={phase === "ready"}>
        <section className="jobs-board" aria-label={t("title")} data-section="jobs">
          <div className="jobs-toolbar">
            <p className="jobs-count">
              {t("count", { total: jobs.length, open: openCount })}
            </p>
            <Button type="button" data-action="new-job" disabled={busy} onClick={startCreate}>
              {t("add")}
            </Button>
          </div>

          {composerOpen ? (
            <form className="jobs-form" noValidate onSubmit={(event) => void saveJob(event)}>
              <h2 className="jobs-form-title">{editingId ? t("edit") : t("add")}</h2>
              {formAlert ? (
                <p className="jobs-form-alert" role="alert" data-job-form-alert="">
                  {formAlert}
                </p>
              ) : null}
              <div className="jobs-form-grid">
                <label className="settings-field" data-invalid={fieldErrors.title ? "true" : undefined}>
                  <span>{t("titleField")}</span>
                  <input
                    value={form.title}
                    onChange={(event) => setField("title", event.target.value)}
                    disabled={busy}
                    data-field="job-title"
                    autoComplete="off"
                    aria-invalid={fieldErrors.title ? true : undefined}
                    aria-describedby={fieldErrors.title ? "job-title-error" : undefined}
                  />
                  {fieldErrors.title ? (
                    <em id="job-title-error" className="jobs-field-error">{fieldErrors.title}</em>
                  ) : null}
                </label>
                <label className="settings-field" data-invalid={fieldErrors.jdUrl ? "true" : undefined}>
                  <span>{t("jdUrl")}</span>
                  <input
                    type="url"
                    value={form.jdUrl}
                    onChange={(event) => setField("jdUrl", event.target.value)}
                    disabled={busy}
                    placeholder={t("jdUrlPlaceholder")}
                    data-field="job-jd-url"
                    autoComplete="off"
                    aria-invalid={fieldErrors.jdUrl ? true : undefined}
                    aria-describedby={fieldErrors.jdUrl ? "job-jd-url-error" : undefined}
                  />
                  {fieldErrors.jdUrl ? (
                    <em id="job-jd-url-error" className="jobs-field-error">{fieldErrors.jdUrl}</em>
                  ) : null}
                </label>
                <label className="settings-field" data-invalid={fieldErrors.contact ? "true" : undefined}>
                  <span>{t("contact")}</span>
                  <input
                    value={form.contact}
                    onChange={(event) => setField("contact", event.target.value)}
                    disabled={busy}
                    data-field="job-contact"
                    autoComplete="off"
                    aria-invalid={fieldErrors.contact ? true : undefined}
                    aria-describedby={fieldErrors.contact ? "job-contact-error" : undefined}
                  />
                  {fieldErrors.contact ? (
                    <em id="job-contact-error" className="jobs-field-error">{fieldErrors.contact}</em>
                  ) : null}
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
                  <select
                    value={form.employmentType}
                    onChange={(event) => setField("employmentType", event.target.value as EmploymentType | "")}
                    disabled={busy}
                    data-field="job-type"
                  >
                    <option value="">{t("employmentTypeNone")}</option>
                    {EMPLOYMENT_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {t(`employmentTypes.${type}`)}
                      </option>
                    ))}
                  </select>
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
              </div>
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
              <fieldset className="jobs-required" data-field="job-required-fields">
                <legend>{t("requiredFields")}</legend>
                <p className="lede">{t("requiredFieldsHint")}</p>
                <div className="jobs-required-grid">
                  {LOCKED_JOB_FIELDS.map((field) => (
                    <label key={field} className="jobs-chip" data-locked="true">
                      <input type="checkbox" checked disabled data-required-field={field} />
                      <span>{fieldLabel(field)}</span>
                      <em>{t("requiredLocked")}</em>
                    </label>
                  ))}
                  {OPTIONAL_FIELDS.map((field) => {
                    const checked = form.requiredFields.includes(field);
                    return (
                      <label key={field} className="jobs-chip" data-on={checked ? "true" : "false"}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={busy}
                          data-required-field={field}
                          onChange={(event) => toggleRequired(field, event.target.checked)}
                        />
                        <span>{fieldLabel(field)}</span>
                        <em>{checked ? t("requiredOn") : t("optional")}</em>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <div className="settings-profile-actions">
                <Button type="submit" disabled={busy} data-action="save-job">
                  {editingId ? t("update") : t("create")}
                </Button>
                <Button type="button" variant="ghost" disabled={busy} onClick={resetForm}>
                  {t("cancel")}
                </Button>
                {notice ? (
                  <p className="settings-inline-notice" role="status">
                    {notice}
                  </p>
                ) : null}
              </div>
            </form>
          ) : notice ? (
            <p className="settings-inline-notice" role="status">
              {notice}
            </p>
          ) : null}

          {jobs.length === 0 ? (
            <p className="lede">{t("empty")}</p>
          ) : (
            <ul className="jobs-grid">
              {jobs.map((row) => (
                <li
                  key={row.id}
                  className="jobs-card"
                  data-job={row.id}
                  data-job-status={row.status}
                >
                  <div className="jobs-card-head">
                    <div>
                      <strong>{row.title}</strong>
                      <p className="jobs-card-meta">
                        {[row.location, employmentLabel(row.employmentType)].filter((item) => item.trim()).join(" · ") || t("noMeta")}
                      </p>
                    </div>
                    <span className="jobs-status" data-job-status-label={row.status}>
                      {statusLabel(row.status)}
                    </span>
                  </div>
                  <dl className="jobs-card-facts">
                    <div>
                      <dt>{t("jdUrl")}</dt>
                      <dd>
                        <a href={row.jdUrl} target="_blank" rel="noreferrer">
                          {jdLabel(row.jdUrl)}
                        </a>
                      </dd>
                    </div>
                    <div>
                      <dt>{t("contact")}</dt>
                      <dd>{row.contact}</dd>
                    </div>
                  </dl>
                  {row.notes.trim() ? <p className="jobs-card-notes">{row.notes}</p> : null}
                  <ul className="jobs-card-fields" aria-label={t("requiredFields")}>
                    {row.requiredFields.map((field) => (
                      <li key={field}>{fieldLabel(field)}</li>
                    ))}
                  </ul>
                  <div className="jobs-card-actions">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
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
                </li>
              ))}
            </ul>
          )}
        </section>
      </Stage>
    </>
  );
}
