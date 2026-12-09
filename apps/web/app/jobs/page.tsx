"use client";

import { useTranslations } from "next-intl";
import { JobsManager } from "@/components/jobs-manager";

export default function JobsPage() {
  const t = useTranslations("jobs");

  return (
    <div className="page-stack" data-page="jobs">
      <header className="page-head">
        <h1 data-page-title="jobs">{t("title")}</h1>
        <p className="lede">{t("lede")}</p>
      </header>
      <JobsManager />
    </div>
  );
}
