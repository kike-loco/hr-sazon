"use client";

import { useTranslations } from "next-intl";
import { PrefillsManager } from "@/components/prefills-manager";

export default function PrefillsPage() {
  const t = useTranslations("prefills");

  return (
    <div className="page-stack" data-page="prefills">
      <header className="page-head">
        <h1 data-page-title="prefills">{t("title")}</h1>
        <p className="lede">{t("lede")}</p>
      </header>
      <PrefillsManager />
    </div>
  );
}
