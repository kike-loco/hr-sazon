export type GoogleCalendarFailureKind = "auth" | "api";

export type GoogleCalendarFailure = {
  kind: GoogleCalendarFailureKind;
  reason: string;
};

const ACCESS_TOKEN_TTL_MS = 55 * 60_000;

function googleErrorReason(body: string): string {
  try {
    const parsed = JSON.parse(body) as {
      error?: { status?: string; errors?: { reason?: string }[]; message?: string };
    };
    const reason = parsed.error?.errors?.[0]?.reason?.trim();
    if (reason) return reason;
    const message = parsed.error?.message ?? "";
    if (/has not been used|is disabled|accessNotConfigured/i.test(message)) {
      return "accessNotConfigured";
    }
    if (/insufficient/i.test(message)) return "insufficientPermissions";
    return parsed.error?.status ?? "";
  } catch {
    if (/has not been used|is disabled|accessNotConfigured/i.test(body)) {
      return "accessNotConfigured";
    }
    return "";
  }
}

/** Map a Google Calendar HTTP failure to reconnect vs load-error. */
export function googleCalendarFailure(status: number, body: string): GoogleCalendarFailure {
  const reason = googleErrorReason(body);
  if (status === 401) return { kind: "auth", reason: reason || "unauthorized" };
  if (status === 403 && (reason === "insufficientPermissions" || reason === "ACCESS_TOKEN_SCOPE_INSUFFICIENT")) {
    return { kind: "auth", reason };
  }
  return { kind: "api", reason: reason || `http_${status}` };
}

export function shouldClearGoogleCred(kind: GoogleCalendarFailureKind): boolean {
  return kind === "auth";
}

export function isGoogleCredFresh(storedAt: number, now = Date.now()): boolean {
  if (!Number.isFinite(storedAt) || storedAt <= 0) return false;
  return now - storedAt < ACCESS_TOKEN_TTL_MS;
}
