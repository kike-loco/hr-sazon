"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { DummyQr } from "@/components/dummy-qr";
import { ALLOW_WA_SIMULATE } from "@/lib/wa-simulate";

type Kind = "real" | "waiting" | "dummy" | "error";
type PublicKind = "real" | "waiting" | "dummy";

const POLL_MS = 1500;
/** After this many failed PNG polls with no payload/dataUrl, surface a clear error. */
const MAX_WAIT_MS = 45_000;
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
  offline = false,
  dataUrl,
  payload,
  onKind,
}: {
  tryReal: boolean;
  /** Bridge HTTP unreachable / misconfigured — do not pretend QR is still generating. */
  offline?: boolean;
  dataUrl?: string | null;
  payload?: string | null;
  onKind?: (kind: PublicKind) => void;
}) {
  const t = useTranslations("a11y");
  const tChat = useTranslations("chat");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [kind, setKind] = useState<Kind>(
    offline ? "error" : tryReal ? "waiting" : WA_SIM_ON ? "dummy" : "waiting",
  );
  const [imgSrc, setImgSrc] = useState("");
  const [errorDetail, setErrorDetail] = useState("");

  useEffect(() => {
    const publicKind: PublicKind = kind === "error" || kind === "waiting" ? "waiting" : kind;
    onKind?.(publicKind);
  }, [kind, onKind]);

  useEffect(() => {
    if (offline) {
      setKind("error");
      setImgSrc("");
      setErrorDetail(tChat("noBridge"));
      return;
    }

    if (!tryReal) {
      setKind(WA_SIM_ON ? "dummy" : "waiting");
      setImgSrc("");
      setErrorDetail("");
      return;
    }

    let stop = false;
    let objectUrl = "";
    const startedAt = Date.now();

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
        if (!stop) {
          setErrorDetail("");
          setKind("real");
        }
        return true;
      } catch {
        return false;
      }
    }

    async function paintDataUrl(url: string) {
      if (!isImageDataUrl(url)) return false;
      if (!stop) {
        setImgSrc(url);
        setErrorDetail("");
        setKind("real");
      }
      return true;
    }

    async function paintPng() {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 8_000);
      try {
        const response = await fetch("/api/wa/qr", {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        const type = response.headers.get("content-type") ?? "";
        if (!response.ok || !type.includes("image/")) return false;
        const blob = await response.blob();
        if (blob.size < 64) return false;
        clearUrl();
        objectUrl = URL.createObjectURL(blob);
        if (!stop) {
          setImgSrc(objectUrl);
          setErrorDetail("");
          setKind("real");
        }
        return true;
      } catch {
        return false;
      } finally {
        window.clearTimeout(timer);
      }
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
        if (!stop) {
          if (Date.now() - startedAt >= MAX_WAIT_MS) {
            setKind("error");
            setErrorDetail(tChat("qrTimeout"));
            await new Promise((resolve) => window.setTimeout(resolve, POLL_MS * 4));
            continue;
          }
          setKind((current) => (current === "real" ? current : "waiting"));
        }
        await new Promise((resolve) => window.setTimeout(resolve, POLL_MS));
      }
    }

    void tick();
    return () => {
      stop = true;
      clearUrl();
    };
  }, [tryReal, offline, dataUrl, payload, tChat]);

  if (!tryReal && !offline && kind === "dummy" && WA_SIM_ON) {
    return <DummyQr size={280} />;
  }

  const placeholder =
    kind === "error"
      ? errorDetail || tChat("qrTimeout")
      : tChat("generatingQr");

  return (
    <div
      className="wa-qr-frame"
      data-qr-surface={kind === "real" ? "real" : kind === "error" ? "error" : "waiting"}
    >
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
          role="status"
          aria-live="polite"
          style={{
            width: 280,
            height: 280,
            display: "grid",
            placeItems: "center",
            background: kind === "error" ? "#fef2f2" : "#f3f4f6",
            color: kind === "error" ? "#991b1b" : "#111827",
            border: kind === "error" ? "1px solid #fecaca" : "1px solid #e5e7eb",
            borderRadius: 12,
            fontSize: 14,
            fontWeight: 500,
            lineHeight: 1.4,
            textAlign: "center",
            padding: 20,
          }}
        >
          {placeholder}
        </div>
      ) : null}
    </div>
  );
}
