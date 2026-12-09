import { createAvatar } from "@dicebear/core";
import * as lorelei from "@dicebear/lorelei";

/**
 * Stable DiceBear seed. Prefer candidate id so the face stays put when the
 * name is filled in later; fall back to name/phone for ad-hoc callers.
 */
export function candidateAvatarSeed(input: {
  id: string;
  name?: string;
  phone?: string;
}): string {
  if (input.id.trim()) return input.id.trim();
  return input.name?.trim() || input.phone?.trim() || "candidate";
}

/** Local SVG data URI — deterministic for the same seed. */
export function candidateAvatarDataUri(seed: string, size = 128): string {
  return createAvatar(lorelei, {
    seed,
    size,
    backgroundType: ["solid"],
    backgroundColor: ["b6e3f4", "c0aede", "d1d4f9", "ffd5dc", "ffdfbf"],
  }).toDataUri();
}
