"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { useWaReady } from "@/hooks/use-wa-ready";

/** Stay on /graph until WhatsApp is linked so the setup tour can run. */
export function GraphGate({ studioUrl }: { studioUrl: string }) {
  const t = useTranslations("graph");
  const tWa = useTranslations("waTour");
  const waReady = useWaReady();

  useEffect(() => {
    if (waReady === true) window.location.replace(studioUrl);
  }, [studioUrl, waReady]);

  return (
    <div className="page-stack" data-page="graph">
      <header className="page-head">
        <h1 data-page-title="graph">{t("title")}</h1>
        <p className="lede">{waReady === true ? t("title") : tWa("setupDescription")}</p>
        {waReady === false ? <p className="lede">{t("waitingSetup")}</p> : null}
      </header>
    </div>
  );
}
