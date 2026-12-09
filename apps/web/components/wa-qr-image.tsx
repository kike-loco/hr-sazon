"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { DummyQr } from "@/components/dummy-qr";

type Kind = "real" | "dummy";

const POLL_MS = 2000;

/**
 * Always paints a visible QR surface for `#wa-qr` / driver.js.
 * Prefers a live bridge PNG; falls back to a dummy SVG immediately.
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
  const [kind, setKind] = useState<Kind>("dummy");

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
        setKind("dummy");
        await new Promise((resolve) => window.setTimeout(resolve, POLL_MS));
      }
    }

    setKind("dummy");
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

  return <DummyQr size={280} />;
}
