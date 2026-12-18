/**
 * Compile-time WhatsApp link simulation gate.
 * Controlled only by Vercel / Compose env `NEXT_PUBLIC_ALLOW_WA_SIMULATE`:
 * Local default = 1, Preview/Production = 0.
 * Next inlines NEXT_PUBLIC_* so prod builds with =0 tree-shake simulate UI.
 */
export const ALLOW_WA_SIMULATE = process.env.NEXT_PUBLIC_ALLOW_WA_SIMULATE === "1";

export const WA_SIMULATED_LINK_KEY = "hr-wa-simulated-link";
/** E2E / rare opt-out: skip auto-arm so QR UI can be tested with simulate builds. */
export const WA_SIMULATED_OPT_OUT_KEY = "hr-wa-simulated-opt-out";

/** @deprecated Prefer ALLOW_WA_SIMULATE for tree-shaking. */
export function allowWaSimulate(): boolean {
  return ALLOW_WA_SIMULATE;
}

function optedOut(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(WA_SIMULATED_OPT_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Local default: arm fake WA Web as soon as the client runs.
 * No button click required. No-op when simulate is off (prod) or opted out.
 */
export function ensureSimulatedWaLink(): boolean {
  if (!ALLOW_WA_SIMULATE || optedOut()) return false;
  if (typeof window === "undefined") return true;
  try {
    sessionStorage.setItem(WA_SIMULATED_LINK_KEY, "1");
  } catch {
    /* ignore */
  }
  return true;
}

export function readSimulatedWaLink(): boolean {
  if (!ALLOW_WA_SIMULATE || optedOut()) return false;
  if (typeof window === "undefined") return true;
  try {
    if (sessionStorage.getItem(WA_SIMULATED_LINK_KEY) === "1") return true;
  } catch {
    /* ignore */
  }
  return ensureSimulatedWaLink();
}
