import {
  ALLOW_WA_SIMULATE,
  ensureSimulatedWaLink,
  readSimulatedWaLink,
} from "@/lib/wa-simulate";

export const WA_SETUP_HREF = "/candidatos?setup=wa";
export const WA_READY_EVENT = "hr-wa-ready";

export function simulatedWaLink(): boolean {
  return readSimulatedWaLink();
}

export function announceWaReady() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(WA_READY_EVENT));
}

/** Arm fake WA + notify listeners. Idempotent; prod / opt-out no-op. */
export function armLocalWaSimulate() {
  if (!ALLOW_WA_SIMULATE) return;
  if (!ensureSimulatedWaLink()) return;
  announceWaReady();
}

export async function fetchWaReady(signal?: AbortSignal): Promise<boolean> {
  if (ALLOW_WA_SIMULATE && readSimulatedWaLink()) {
    ensureSimulatedWaLink();
    return true;
  }
  try {
    const response = await fetch("/api/wa/status", {
      cache: "no-store",
      credentials: "same-origin",
      signal,
    });
    if (!response.ok) return simulatedWaLink();
    const body = (await response.json()) as { ready?: boolean };
    return Boolean(body.ready) || simulatedWaLink();
  } catch {
    return simulatedWaLink();
  }
}
