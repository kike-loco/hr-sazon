import { createAvatar } from "@dicebear/core";
import * as lorelei from "@dicebear/lorelei";

/**
 * Stable DiceBear seed. Prefer candidate id so the face stays put when the
 * name is filled in later; fall back to name/phone for ad-hoc callers.
 * Gender is folded into the seed so the portrait visibly changes with it.
 */
export function candidateAvatarSeed(input: {
  id: string;
  name?: string;
  phone?: string;
  gender?: string;
}): string {
  const base = input.id.trim() || input.name?.trim() || input.phone?.trim() || "candidate";
  const gender = input.gender?.trim();
  return gender ? `${base}::${gender}` : base;
}

type LoreleiExtras = {
  beardProbability?: number;
  earringsProbability?: number;
  hairAccessoriesProbability?: number;
};

function genderStyle(gender?: string): LoreleiExtras {
  switch (gender?.trim()) {
    case "woman":
      return { beardProbability: 0, earringsProbability: 60, hairAccessoriesProbability: 45 };
    case "man":
      return { beardProbability: 50, earringsProbability: 0, hairAccessoriesProbability: 0 };
    case "non_binary":
      return { beardProbability: 12, earringsProbability: 30, hairAccessoriesProbability: 25 };
    case "other":
      return { beardProbability: 20, earringsProbability: 20, hairAccessoriesProbability: 20 };
    default:
      // prefer_not / unset — neutral mix from seed alone
      return { beardProbability: 20, earringsProbability: 20, hairAccessoriesProbability: 15 };
  }
}

/** Local SVG data URI — deterministic for the same seed + gender. */
export function candidateAvatarDataUri(
  seed: string,
  size = 128,
  gender?: string,
): string {
  return createAvatar(lorelei, {
    seed,
    size,
    backgroundType: ["solid"],
    backgroundColor: ["b6e3f4", "c0aede", "d1d4f9", "ffd5dc", "ffdfbf"],
    ...genderStyle(gender),
  }).toDataUri();
}
