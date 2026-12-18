"use client";

import { useEffect, useState } from "react";
import { ALLOW_WA_SIMULATE } from "@/lib/wa-simulate";
import { armLocalWaSimulate, fetchWaReady, WA_READY_EVENT } from "@/lib/wa-ready";

/** Recruiter WhatsApp readiness: live bridge, or local simulated link (on by default). */
export function useWaReady(): boolean | null {
  const [ready, setReady] = useState<boolean | null>(ALLOW_WA_SIMULATE ? true : null);

  useEffect(() => {
    let stop = false;

    if (ALLOW_WA_SIMULATE) {
      armLocalWaSimulate();
      setReady(true);
    }

    async function tick() {
      const controller = new AbortController();
      const abortTimer = window.setTimeout(() => controller.abort(), 12_000);
      const value = await fetchWaReady(controller.signal);
      window.clearTimeout(abortTimer);
      if (!stop) setReady(value);
    }

    function onReady() {
      if (!stop) setReady(true);
    }

    void tick();
    const timer = window.setInterval(() => void tick(), 4000);
    window.addEventListener(WA_READY_EVENT, onReady);
    return () => {
      stop = true;
      window.clearInterval(timer);
      window.removeEventListener(WA_READY_EVENT, onReady);
    };
  }, []);

  return ready;
}
