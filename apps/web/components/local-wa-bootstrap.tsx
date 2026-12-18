"use client";

import { useLayoutEffect } from "react";
import { ALLOW_WA_SIMULATE } from "@/lib/wa-simulate";
import { armLocalWaSimulate } from "@/lib/wa-ready";

const WA_SIM_ON = ALLOW_WA_SIMULATE;

/**
 * Zero-click local default: fake WA Web is linked before paint.
 * Tree-shaken when NEXT_PUBLIC_ALLOW_WA_SIMULATE != 1.
 */
export function LocalWaBootstrap() {
  useLayoutEffect(() => {
    if (!WA_SIM_ON) return;
    armLocalWaSimulate();
  }, []);

  return null;
}
