"use client";

import { useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Stage } from "@/components/stage";
import { attention } from "@/lib/motion";
import type { Profile } from "@sazon/screening";

type FormValues = {
  firstName: string;
  lastName: string;
  notes: string;
  hasLicense: "yes" | "no";
  city: string;
  availability: string;
  schedule: string;
  experienceYears: string;
  platforms: string;
  startDate: string;
};

const emptyForm: FormValues = {
  firstName: "",
  lastName: "",
  notes: "",
  hasLicense: "yes",
  city: "",
  availability: "full-time",
  schedule: "morning",
  experienceYears: "0",
  platforms: "",
  startDate: "",
};

function valuesFromProfile(profile: Partial<Profile> | undefined): FormValues {
  if (!profile) return emptyForm;
  const firstName = profile.firstName?.trim()
    || profile.fullName?.trim().split(/\s+/).filter(Boolean)[0]
    || "";
  const lastName = profile.lastName?.trim()
    || profile.fullName?.trim().split(/\s+/).filter(Boolean).slice(1).join(" ")
    || "";
  return {
    firstName,
    lastName,
    notes: profile.notes ?? "",
    hasLicense: profile.hasLicense === false ? "no" : "yes",
    city: profile.city ?? "",
    availability: profile.availability ?? "full-time",
    schedule: profile.schedule ?? "morning",
    experienceYears: String(profile.experienceYears ?? 0),
    platforms: (profile.platforms ?? []).join(", "),
    startDate: profile.startDate ?? "",
  };
}

function Form() {
  const params = useSearchParams();
  const token = params.get("t") ?? "";
  const t = useTranslations("profileForm");
  const tCommon = useTranslations("common");
  const [phase, setPhase] = useState<"loading" | "ready" | "missing" | "saved" | "error">("loading");
  const [summary, setSummary] = useState("");
  const [dirty, setDirty] = useState(false);
  const [values, setValues] = useState<FormValues>(emptyForm);

  useEffect(() => {
    if (!token) {
      setPhase("missing");
      return;
    }
    void fetch(`/api/perfil?t=${encodeURIComponent(token)}`).then(async (response) => {
      if (!response.ok) {
        setPhase("missing");
        return;
      }
      const body = (await response.json()) as { profile?: Partial<Profile> };
      setValues(valuesFromProfile(body.profile));
      setPhase("ready");
    }).catch(() => setPhase("error"));
  }, [token]);

  useEffect(() => {
    if (!dirty || phase !== "ready") return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, phase]);

  function setField<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setDirty(true);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const firstName = values.firstName.trim();
    const lastName = values.lastName.trim();
    if (!firstName || !lastName) return;
    const response = await fetch("/api/perfil", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        token,
        profile: {
          firstName,
          lastName,
          notes: values.notes.trim(),
          hasLicense: values.hasLicense === "yes",
          city: values.city.trim(),
          availability: values.availability,
          schedule: values.schedule,
          experienceYears: Number(values.experienceYears || 0),
          platforms: values.platforms.split(",").map((item) => item.trim()).filter(Boolean),
          startDate: values.startDate,
        },
      }),
    });
    if (!response.ok) {
      setPhase("missing");
      return;
    }
    const body = (await response.json()) as { summary: string };
    setSummary(body.summary);
    setDirty(false);
    setPhase("saved");
  }

  return (
    <div data-page="profile">
    <Stage show={phase === "loading"}>
      <div className="ficha skeleton" aria-busy="true" inert aria-hidden="true">
        <p>{t("title")}</p>
        <p>{t("name")}</p>
        <p>{t("lastName")}</p>
        <p>{t("notes")}</p>
        <p>{t("city")}</p>
        <p>{t("schedule")}</p>
      </div>
    </Stage>
    <Stage show={phase === "missing" || phase === "error"}>
      <TokenAlert>
        {phase === "missing" ? t("missing") : t("error")}
      </TokenAlert>
    </Stage>
    <Stage show={phase === "saved"}><p>{t("saved", { summary })}</p></Stage>
    <Stage show={phase === "ready"}>
    <form onSubmit={onSubmit} className="ficha" data-form="profile">
      <h1 data-page-title="profile">{t("title")}</h1>
      <label className="field">{t("name")}
        <input
          name="firstName"
          autoComplete="given-name"
          required
          value={values.firstName}
          onChange={(event) => setField("firstName", event.target.value)}
          data-field="first-name"
        />
      </label>
      <label className="field">{t("lastName")}
        <input
          name="lastName"
          autoComplete="family-name"
          required
          value={values.lastName}
          onChange={(event) => setField("lastName", event.target.value)}
          data-field="last-name"
        />
      </label>
      <label className="field">{t("notes")}
        <textarea
          name="notes"
          rows={4}
          spellCheck
          placeholder={t("notesPlaceholder")}
          value={values.notes}
          onChange={(event) => setField("notes", event.target.value)}
          data-field="notes"
        />
      </label>
      <label className="field">{t("license")}
        <select
          name="hasLicense"
          required
          value={values.hasLicense}
          onChange={(event) => setField("hasLicense", event.target.value === "no" ? "no" : "yes")}
        >
          <option value="yes">{tCommon("yes")}</option>
          <option value="no">{tCommon("no")}</option>
        </select>
      </label>
      <label className="field">{t("city")}
        <input
          name="city"
          autoComplete="address-level2"
          required
          value={values.city}
          onChange={(event) => setField("city", event.target.value)}
        />
      </label>
      <label className="field">{t("availability")}
        <select
          name="availability"
          value={values.availability}
          onChange={(event) => setField("availability", event.target.value)}
        >
          <option value="full-time">{t("fullTime")}</option>
          <option value="part-time">{t("partTime")}</option>
          <option value="weekends">{t("weekends")}</option>
        </select>
      </label>
      <label className="field">{t("schedule")}
        <select
          name="schedule"
          value={values.schedule}
          onChange={(event) => setField("schedule", event.target.value)}
        >
          <option value="morning">{t("morning")}</option>
          <option value="afternoon">{t("afternoon")}</option>
          <option value="evening">{t("evening")}</option>
          <option value="flexible">{t("flexible")}</option>
        </select>
      </label>
      <label className="field">{t("experienceYears")}
        <input
          name="experienceYears"
          type="number"
          min="0"
          inputMode="numeric"
          autoComplete="off"
          value={values.experienceYears}
          onChange={(event) => setField("experienceYears", event.target.value)}
        />
      </label>
      <label className="field">{t("apps")}
        <input
          name="platforms"
          autoComplete="off"
          spellCheck={false}
          placeholder="Glovo"
          value={values.platforms}
          onChange={(event) => setField("platforms", event.target.value)}
        />
      </label>
      <label className="field">{t("start")}
        <input
          name="startDate"
          type="date"
          required
          value={values.startDate}
          onChange={(event) => setField("startDate", event.target.value)}
        />
      </label>
      <button className="primary" type="submit" data-action="save-profile">{tCommon("save")}</button>
    </form>
    </Stage>
    </div>
  );
}

function TokenAlert({ children }: { children: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (ref.current) void attention(ref.current);
  }, []);
  return <p ref={ref} role="alert" data-alert="profile-token">{children}</p>;
}

function ProfileFallback() {
  const t = useTranslations("profileForm");
  return (
    <div className="ficha skeleton" aria-busy="true" aria-hidden="true">
      <h1>{t("title")}</h1>
      <p>{t("name")}</p>
      <p>{t("lastName")}</p>
      <p>{t("notes")}</p>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<ProfileFallback />}>
      <Form />
    </Suspense>
  );
}
