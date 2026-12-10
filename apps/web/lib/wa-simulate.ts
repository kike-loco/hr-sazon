/**
 * Compile-time WhatsApp link simulation gate.
 * Controlled only by Vercel env `NEXT_PUBLIC_ALLOW_WA_SIMULATE`:
 * Development = 1, Preview/Production = 0.
 * Next inlines NEXT_PUBLIC_* so prod builds with =0 tree-shake simulate UI.
 */
export const ALLOW_WA_SIMULATE = process.env.NEXT_PUBLIC_ALLOW_WA_SIMULATE === "1";

/** @deprecated Prefer ALLOW_WA_SIMULATE for tree-shaking. */
export function allowWaSimulate(): boolean {
  return ALLOW_WA_SIMULATE;
}
