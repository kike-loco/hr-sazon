"use client";

import { useEffect } from "react";
import { ALLOW_WA_SIMULATE } from "@/lib/wa-simulate";
import { announceWaReady } from "@/lib/wa-ready";

const WA_SIM_ON = ALLOW_WA_SIMULATE;

/**
 * Local default: mark WhatsApp as linked without a real WA Web session.
 * Tree-shaken away when NEXT_PUBLIC_ALLOW_WA_SIMULATE != 1 (prod).
 */
export function LocalWaBootstrap() {
  useEffect(() => {
    if (!WA_SIM_ON) return;
    try {
      if (sessionStorage.getItem("hr-wa-simulated-link") === "1") {
        announceWaReady();
        return;
      }
      sessionStorage.setItem("hr-wa-simulated-link", "1");
      announceWaReady();
    } catch {
      /* ignore */
    }
  }, []);

  return null;
}
