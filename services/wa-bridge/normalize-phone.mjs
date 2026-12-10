/** Digits-only E.164-ish normalize; Mexico mobiles often need 521 prefix. */
export function normalizeDigits(raw) {
  let digits = String(raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("52") && digits.length === 12 && digits[2] !== "1") {
    digits = `521${digits.slice(2)}`;
  }
  return digits;
}

export function toJid(raw) {
  const digits = normalizeDigits(raw);
  if (!digits) return "";
  return `${digits}@s.whatsapp.net`;
}

export function safeSessionId(id) {
  const value = String(id ?? "").trim();
  if (!/^[a-zA-Z0-9_-]{3,128}$/.test(value)) return null;
  return value;
}
