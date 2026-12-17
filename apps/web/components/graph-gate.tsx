"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { useWaReady } from "@/hooks/use-wa-ready";

/** Local Graph is disabled. Production waits for WhatsApp, then opens Studio. */
export function GraphGate({ studioUrl }: { studioUrl: string | null }) {
  const t = useTranslations("graph");
  const tWa = useTranslations("waTour");
  const waReady = useWaReady();
  const disabled = !studioUrl;

  useEffect(() => {
    if (studioUrl && waReady === true) window.location.replace(studioUrl);
  }, [studioUrl, waReady]);

  return (
    <div className="page-stack" data-page="graph" data-graph={disabled ? "disabled" : "studio"}>
      <header className="page-head">
        <h1 data-page-title="graph">{t("title")}</h1>
        {disabled ? (
          <p className="lede" data-graph-disabled="true">{t("onlyAvailableInProd")}</p>
        ) : (
          <>
            <p className="lede">{waReady === true ? t("title") : tWa("setupDescription")}</p>
            {waReady === false ? <p className="lede">{t("waitingSetup")}</p> : null}
          </>
        )}
      </header>
    </div>
  );
}
