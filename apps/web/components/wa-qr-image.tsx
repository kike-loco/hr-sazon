"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { DummyQr } from "@/components/dummy-qr";

type Kind = "real" | "waiting" | "dummy";

const POLL_MS = 2000;

/**
 * Prefers a live bridge PNG for the signed-in recruiter session.
 * Shows a waiting surface while the bridge generates QR; dummy only if bridge is unavailable.
 */
export function WaQrImage({
  tryReal,
  onKind,
}: {
  tryReal: boolean;
  onKind?: (kind: Kind) => void;
}) {
  const t = useTranslations("a11y");
  const [src, setSrc] = useState("");
  const [kind, setKind] = useState<Kind>(tryReal ? "waiting" : "dummy");

  useEffect(() => {
    onKind?.(kind);
  }, [kind, onKind]);

  useEffect(() => {
    if (!tryReal) {
      setSrc("");
      setKind("dummy");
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
      setKind("waiting");
      while (!stop) {
        const response = await fetch("/api/wa/qr", { credentials: "same-origin", cache: "no-store" });
        const type = response.headers.get("content-type") ?? "";
        if (response.ok && type.includes("image/")) {
          const blob = await response.blob();
          if (blob.size > 0) {
            if (stop) return;
            clearUrl();
            objectUrl = URL.createObjectURL(blob);
            setSrc(objectUrl);
            setKind("real");
            return;
          }
        }
        if (response.status === 401) {
          setKind("dummy");
          return;
        }
        if (response.status === 204) {
          setKind("waiting");
          await new Promise((resolve) => window.setTimeout(resolve, POLL_MS));
          continue;
        }
        setKind("waiting");
        await new Promise((resolve) => window.setTimeout(resolve, POLL_MS));
      }
    }

    setSrc("");
    void pull();
    return () => {
      stop = true;
      clearUrl();
    };
  }, [tryReal]);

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

  if (kind === "waiting") {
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
        Generando QR…
      </div>
    );
  }

  return <DummyQr size={280} />;
}
