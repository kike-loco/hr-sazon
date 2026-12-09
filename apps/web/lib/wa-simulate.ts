/** Local/e2e-only WhatsApp link simulation. Never enabled in production builds unless forced. */
export function allowWaSimulate(): boolean {
  if (process.env.NEXT_PUBLIC_ALLOW_WA_SIMULATE === "1") return true;
  if (process.env.NEXT_PUBLIC_ALLOW_WA_SIMULATE === "0") return false;
  return process.env.NODE_ENV !== "production";
}
