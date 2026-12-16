import { ALLOW_WA_SIMULATE } from "@/lib/wa-simulate";

export const WA_SETUP_HREF = "/candidatos?setup=wa";
export const WA_READY_EVENT = "hr-wa-ready";

export function simulatedWaLink(): boolean {
  if (!ALLOW_WA_SIMULATE) return false;
  try {
    return sessionStorage.getItem("hr-wa-simulated-link") === "1";
  } catch {
    return false;
  }
}

export function announceWaReady() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(WA_READY_EVENT));
}

export async function fetchWaReady(signal?: AbortSignal): Promise<boolean> {
  if (simulatedWaLink()) return true;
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
