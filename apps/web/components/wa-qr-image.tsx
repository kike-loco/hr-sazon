"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { DummyQr } from "@/components/dummy-qr";

type Kind = "real" | "waiting" | "dummy";

const POLL_MS = 1500;
/** Inlined so prod builds with NEXT_PUBLIC_ALLOW_WA_SIMULATE=0 never ship DummyQr. */
const WA_SIM_ON = process.env.NEXT_PUBLIC_ALLOW_WA_SIMULATE === "1";

/**
 * Always prefers a live Baileys PNG / data-URL for the signed-in recruiter.
 * Dummy SVG only when simulation is allowed and the bridge is unreachable.
 */
export function WaQrImage({
  tryReal,
  dataUrl,
  onKind,
}: {
  tryReal: boolean;
  /** Optional QR data URL from /api/wa/status (qr.json) for instant paint. */
  dataUrl?: string | null;
  onKind?: (kind: Kind) => void;
}) {
  const t = useTranslations("a11y");
  const [src, setSrc] = useState(dataUrl && tryReal ? dataUrl : "");
  const [kind, setKind] = useState<Kind>(
    dataUrl && tryReal ? "real" : tryReal ? "waiting" : WA_SIM_ON ? "dummy" : "waiting",
  );

  useEffect(() => {
    onKind?.(kind);
  }, [kind, onKind]);

  useEffect(() => {
    if (dataUrl && tryReal) {
      setSrc(dataUrl);
      setKind("real");
    }
  }, [dataUrl, tryReal]);

  useEffect(() => {
    if (!tryReal) {
      setSrc("");
      setKind(WA_SIM_ON ? "dummy" : "waiting");
      return;
    }

    let stop = false;
    let objectUrl = "";

    function clearUrl() {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = "";
      }
    }

    async function pull() {
      if (!dataUrl) setKind((current) => (current === "real" ? current : "waiting"));
      while (!stop) {
        const response = await fetch("/api/wa/qr", { credentials: "same-origin", cache: "no-store" });
        const type = response.headers.get("content-type") ?? "";
        if (response.ok && type.includes("image/")) {
          const blob = await response.blob();
          if (blob.size > 64) {
            if (stop) return;
            clearUrl();
            objectUrl = URL.createObjectURL(blob);
            setSrc(objectUrl);
            setKind("real");
            // Keep polling so a rotated Baileys QR refreshes the image.
            await new Promise((resolve) => window.setTimeout(resolve, POLL_MS * 2));
            continue;
          }
        }
        if (response.status === 401) {
          setKind(WA_SIM_ON ? "dummy" : "waiting");
          return;
        }
        if (response.status === 204) {
          // Already linked — parent status poll will hide this panel.
          setKind("waiting");
        } else if (!dataUrl) {
          setKind("waiting");
        }
        await new Promise((resolve) => window.setTimeout(resolve, POLL_MS));
      }
    }

    void pull();
    return () => {
      stop = true;
      clearUrl();
    };
  }, [tryReal, dataUrl]);

  if (kind === "real" && src) {
    return (
      <img
        data-qr-surface="real"
        data-qr-loaded="true"
        src={src}
        alt={t("linkQr")}
        width={280}
        height={280}
      />
    );
  }

  if (kind === "dummy" && WA_SIM_ON) {
    return <DummyQr size={280} />;
  }

  return (
    <div
      data-qr-surface="waiting"
      style={{
        width: 280,
        height: 280,
        display: "grid",
        placeItems: "center",
        background: "var(--surface-2, #111827)",
        color: "var(--muted, #9ca3af)",
        borderRadius: 12,
        fontSize: 14,
        textAlign: "center",
        padding: 16,
      }}
    >
      Generando QR de WhatsApp…
    </div>
  );
}
