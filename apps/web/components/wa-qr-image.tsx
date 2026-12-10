"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { DummyQr } from "@/components/dummy-qr";
import { ALLOW_WA_SIMULATE } from "@/lib/wa-simulate";

type Kind = "real" | "waiting" | "dummy";

const POLL_MS = 1500;
const WA_SIM_ON = ALLOW_WA_SIMULATE;

function isImageDataUrl(value: string | null | undefined): value is string {
  return Boolean(value && value.startsWith("data:image/"));
}

function isBaileysPayload(value: string | null | undefined): value is string {
  return Boolean(value && value.startsWith("2@") && value.length > 20);
}

/**
 * Renders a scannable WhatsApp Web QR (never the raw Baileys string as text).
 * Prefers client-side canvas from `payload`, then PNG / data-URL fallbacks.
 */
export function WaQrImage({
  tryReal,
  dataUrl,
  payload,
  onKind,
}: {
  tryReal: boolean;
  dataUrl?: string | null;
  payload?: string | null;
  onKind?: (kind: Kind) => void;
}) {
  const t = useTranslations("a11y");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [kind, setKind] = useState<Kind>(tryReal ? "waiting" : WA_SIM_ON ? "dummy" : "waiting");
  const [imgSrc, setImgSrc] = useState("");

  useEffect(() => {
    onKind?.(kind);
  }, [kind, onKind]);

  useEffect(() => {
    if (!tryReal) {
      setKind(WA_SIM_ON ? "dummy" : "waiting");
      setImgSrc("");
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

    async function paintPayload(raw: string) {
      const canvas = canvasRef.current;
      if (!canvas) return false;
      try {
        const QR = await import("qrcode");
        await QR.toCanvas(canvas, raw, {
          width: 280,
          margin: 2,
          errorCorrectionLevel: "M",
          color: { dark: "#111111", light: "#ffffff" },
        });
        if (!stop) setKind("real");
        return true;
      } catch {
        return false;
      }
    }

    async function paintDataUrl(url: string) {
      if (!isImageDataUrl(url)) return false;
      if (!stop) {
        setImgSrc(url);
        setKind("real");
      }
      return true;
    }

    async function paintPng() {
      const response = await fetch("/api/wa/qr", { credentials: "same-origin", cache: "no-store" });
      const type = response.headers.get("content-type") ?? "";
      if (!response.ok || !type.includes("image/")) return false;
      const blob = await response.blob();
      if (blob.size < 64) return false;
      clearUrl();
      objectUrl = URL.createObjectURL(blob);
      if (!stop) {
        setImgSrc(objectUrl);
        setKind("real");
      }
      return true;
    }

    async function tick() {
      while (!stop) {
        if (isBaileysPayload(payload) && (await paintPayload(payload))) {
          await new Promise((resolve) => window.setTimeout(resolve, POLL_MS * 2));
          continue;
        }
        if (isImageDataUrl(dataUrl) && (await paintDataUrl(dataUrl))) {
          await new Promise((resolve) => window.setTimeout(resolve, POLL_MS * 2));
          continue;
        }
        if (await paintPng()) {
          await new Promise((resolve) => window.setTimeout(resolve, POLL_MS * 2));
          continue;
        }
        if (!stop) setKind((current) => (current === "real" ? current : "waiting"));
        await new Promise((resolve) => window.setTimeout(resolve, POLL_MS));
      }
    }

    void tick();
    return () => {
      stop = true;
      clearUrl();
    };
  }, [tryReal, dataUrl, payload]);

  if (!tryReal && kind === "dummy" && WA_SIM_ON) {
    return <DummyQr size={280} />;
  }

  return (
    <div className="wa-qr-frame" data-qr-surface={kind === "real" ? "real" : "waiting"}>
      <canvas
        ref={canvasRef}
        width={280}
        height={280}
        aria-label={t("linkQr")}
        data-qr-loaded={kind === "real" && !imgSrc ? "true" : undefined}
        style={{
          display: kind === "real" && !imgSrc ? "block" : "none",
          width: 280,
          height: 280,
          borderRadius: 8,
          background: "#fff",
        }}
      />
      {kind === "real" && imgSrc ? (
        <img
          data-qr-loaded="true"
          src={imgSrc}
          alt={t("linkQr")}
          width={280}
          height={280}
          style={{ borderRadius: 8, background: "#fff" }}
        />
      ) : null}
      {kind !== "real" ? (
        <div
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
          Generando código QR…
        </div>
      ) : null}
    </div>
  );
}
