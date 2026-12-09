"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Stage } from "@/components/stage";

type Profile = {
  name: string;
  email: string;
  organizationId: string;
  photoURL: string | null;
  role: string;
};

function initialsOf(name: string, email: string): string {
  const source = name.trim() || email.trim();
  if (!source) return "?";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

function SettingsSkeleton({
  yourAccount,
  name,
  email,
  organization,
  role,
}: {
  yourAccount: string;
  name: string;
  email: string;
  organization: string;
  role: string;
}) {
  return (
    <div className="settings-body skeleton" aria-busy="true" inert aria-hidden="true">
      <section className="settings-profile">
        <h2>{yourAccount}</h2>
        <div className="settings-profile-identity">
          <div className="settings-profile-avatar settings-skel-avatar" />
          <div className="settings-profile-copy min-w-0">
            <p className="settings-profile-name">Display name placeholder</p>
            <p className="lede mb-0">email@example.com</p>
          </div>
        </div>
        <dl className="settings-profile-fields">
          <div>
            <dt>{name}</dt>
            <dd className="settings-skel-line">Name field</dd>
          </div>
          <div>
            <dt>{email}</dt>
            <dd className="settings-skel-line">email@example.com</dd>
          </div>
          <div>
            <dt>{organization}</dt>
            <dd className="settings-skel-line">organization-id</dd>
          </div>
          <div>
            <dt>{role}</dt>
            <dd className="settings-skel-line">Role label</dd>
          </div>
        </dl>
        <div className="settings-profile-actions">
          <span className="settings-skel-btn">Save</span>
        </div>
      </section>
    </div>
  );
}

export default function SettingsPage() {
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");
  const tPrefills = useTranslations("prefills");
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [savePhase, setSavePhase] = useState<"idle" | "loading" | "saved" | "error">("idle");

  useEffect(() => {
    void fetch("/api/session")
      .then(async (response) => {
        if (!response.ok) {
          setPhase("error");
          return;
        }
        const body = (await response.json()) as Profile;
        setProfile(body);
        setNameDraft(body.name);
        setPhase("ready");
      })
      .catch(() => setPhase("error"));
  }, []);

  function roleLabel(role: string): string {
    if (role === "reclutador") return tCommon("recruiter");
    return role.charAt(0).toUpperCase() + role.slice(1);
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    const name = nameDraft.trim();
    if (!name || !profile) return;
    setSavePhase("loading");
    try {
      const response = await fetch("/api/session", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!response.ok) {
        setSavePhase("error");
        return;
      }
      const body = (await response.json()) as Profile;
      setProfile(body);
      setNameDraft(body.name);
      setSavePhase("saved");
    } catch {
      setSavePhase("error");
    }
  }

  const nameDirty = Boolean(profile && nameDraft.trim() !== profile.name);

  return (
    <div className="page-stack" data-page="settings">
      <header className="page-head">
        <h1 data-page-title="settings">{t("title")}</h1>
        <p className="lede">{t("lede")}</p>
      </header>

      <Stage show={phase === "loading"}>
        <SettingsSkeleton
          yourAccount={t("yourAccount")}
          name={t("name")}
          email={t("email")}
          organization={t("organization")}
          role={t("role")}
        />
      </Stage>

      <Stage show={phase === "error"}>
        <p role="alert">{t("loadError")}</p>
      </Stage>

      <Stage show={phase === "ready" && profile !== null}>
        {profile ? (
          <div className="settings-body">
            <section className="settings-profile" aria-labelledby="settings-user-heading">
              <h2 id="settings-user-heading">{t("yourAccount")}</h2>
              <div className="settings-profile-identity">
                <Avatar className="settings-profile-avatar size-16 rounded-xl" size="lg">
                  {profile.photoURL ? (
                    <AvatarImage alt="" src={profile.photoURL} />
                  ) : null}
                  <AvatarFallback className="rounded-xl text-base">
                    {initialsOf(nameDraft || profile.name, profile.email)}
                  </AvatarFallback>
                </Avatar>
                <div className="settings-profile-copy min-w-0">
                  <p className="settings-profile-name truncate">{nameDraft || profile.name}</p>
                  <p className="lede mb-0 truncate">{profile.email}</p>
                </div>
              </div>
              <form className="settings-profile-form" onSubmit={(event) => void saveProfile(event)}>
                <dl className="settings-profile-fields">
                  <div>
                    <dt>
                      <label htmlFor="settings-name">{t("name")}</label>
                    </dt>
                    <dd>
                      <Input
                        id="settings-name"
                        name="name"
                        value={nameDraft}
                        onChange={(event) => {
                          setNameDraft(event.target.value);
                          if (savePhase !== "idle") setSavePhase("idle");
                        }}
                        autoComplete="name"
                        required
                      />
                    </dd>
                  </div>
                  <div>
                    <dt>{t("email")}</dt>
                    <dd>{profile.email}</dd>
                  </div>
                  {profile.organizationId ? (
                    <div>
                      <dt>{t("organization")}</dt>
                      <dd>{profile.organizationId}</dd>
                    </div>
                  ) : null}
                  {profile.role ? (
                    <div>
                      <dt>{t("role")}</dt>
                      <dd>{roleLabel(profile.role)}</dd>
                    </div>
                  ) : null}
                </dl>
                <div className="settings-profile-actions">
                  <Button type="submit" disabled={!nameDirty || savePhase === "loading"}>
                    {savePhase === "loading" ? t("saving") : t("saveProfile")}
                  </Button>
                  {savePhase === "saved" ? (
                    <p className="settings-inline-notice" role="status">{t("profileSaved")}</p>
                  ) : null}
                  {savePhase === "error" ? (
                    <p className="settings-inline-notice" role="alert">{t("profileSaveError")}</p>
                  ) : null}
                </div>
              </form>
            </section>

            <p className="lede">
              <Link href="/prefills" data-nav-link="prefills">
                {tPrefills("manageLink")}
              </Link>
            </p>
          </div>
        ) : null}
      </Stage>
    </div>
  );
}
