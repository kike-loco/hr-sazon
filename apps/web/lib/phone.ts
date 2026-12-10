export type PhoneCountry = "MX" | "ES" | "US";

export const PHONE_COUNTRIES: {
  code: PhoneCountry;
  dial: string;
  label: string;
  nationalLength: number;
  placeholder: string;
}[] = [
  { code: "MX", dial: "52", label: "México", nationalLength: 10, placeholder: "55 1234 5678" },
  { code: "ES", dial: "34", label: "España", nationalLength: 9, placeholder: "600 000 000" },
  { code: "US", dial: "1", label: "USA", nationalLength: 10, placeholder: "415 555 0100" },
];

/** Digits only; Mexico mobiles get the WhatsApp 521 prefix. */
export function normalizePhoneDigits(raw: string): string {
  let digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  // MX: 52 + 10 national (no trunk 1) → 521…
  if (digits.startsWith("52") && digits.length === 12 && digits[2] !== "1") {
    digits = `521${digits.slice(2)}`;
  }
  // Local MX 10-digit mobile without country (starts with 55/33/81/etc.) — leave alone unless composed via country field
  return digits;
}

/** WhatsApp multi-device LIDs look like long numeric ids (not E.164 country phones). */
export function isLikelyWaLid(raw: string | undefined): boolean {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length < 14) return false;
  // Known product country prefixes are shorter when normalized (MX 13, ES 11, US 11).
  if (digits.startsWith("521") && digits.length === 13) return false;
  if (digits.startsWith("52") && digits.length === 12) return false;
  if (digits.startsWith("34") && digits.length === 11) return false;
  if (digits.startsWith("1") && digits.length === 11) return false;
  return digits.length >= 14;
}

/** Canonical E.164-ish (+digits) for storage, or "" if invalid. */
export function normalizePhone(raw: string): string {
  const digits = normalizePhoneDigits(raw);
  if (!digits || isLikelyWaLid(digits)) return "";
  if (digits.length < 8 || digits.length > 15) return "";
  return `+${digits}`;
}

/** Build E.164 from country picker + national digits. */
export function composePhoneE164(country: PhoneCountry, nationalRaw: string): string {
  const national = String(nationalRaw ?? "").replace(/\D/g, "");
  const meta = PHONE_COUNTRIES.find((item) => item.code === country);
  if (!meta || !national) return "";
  if (country === "MX") {
    // Always store WhatsApp-ready MX mobile form.
    if (national.length !== 10) return "";
    return `+521${national}`;
  }
  if (country === "ES") {
    if (national.length !== 9) return "";
    return `+34${national}`;
  }
  if (national.length !== 10) return "";
  return `+1${national}`;
}

export function phonesMatch(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  return normalizePhoneDigits(a) === normalizePhoneDigits(b);
}
