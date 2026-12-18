const BRIDGE_TIMEOUT_MS = 8_000;

function base() {
  return process.env.WHATSAPP_BRIDGE_URL?.replace(/\/$/, "") ?? "";
}

function headers(): HeadersInit {
  const token = process.env.WHATSAPP_BRIDGE_TOKEN ?? "";
  return {
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
}

function sessionPath(recruiterId: string, suffix: string) {
  return `${base()}/sessions/${encodeURIComponent(recruiterId)}${suffix}`;
}

function bridgeSignal(ms = BRIDGE_TIMEOUT_MS): AbortSignal {
  return AbortSignal.timeout(ms);
}

async function bridgeFetch(url: string, init: RequestInit = {}): Promise<Response | null> {
  try {
    return await fetch(url, {
      ...init,
      cache: "no-store",
      signal: init.signal ?? bridgeSignal(),
      headers: {
        ...headers(),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    return null;
  }
}

function safeDataUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // Reject raw Baileys payloads (start with "2@") — only accept image data URLs.
  if (!value.startsWith("data:image/")) return null;
  return value;
}

function safePayload(value: unknown): string | null {
  if (typeof value !== "string" || value.length < 20) return null;
  // Baileys WA Web QR payloads look like "2@...."
  if (!value.startsWith("2@")) return null;
  return value;
}

export type BridgeSessionStatus = {
  ready: boolean;
  /** True only when the bridge HTTP API answered. Configured URL alone is not enough. */
  bridge: boolean;
  pairing?: string;
  phone?: string | null;
  qr?: boolean;
  dataUrl?: string | null;
  payload?: string | null;
};

async function bridgeIsLive(url: string): Promise<boolean> {
  const response = await bridgeFetch(`${url}/live`);
  return Boolean(response?.ok);
}

export async function bridgeHealth(recruiterId: string): Promise<BridgeSessionStatus> {
  const url = base();
  if (!url || !recruiterId) return { ready: false, bridge: false, pairing: "unconfigured" };

  const response = await bridgeFetch(sessionPath(recruiterId, "/qr.json"));
  if (!response?.ok) {
    const fallback = await bridgeFetch(sessionPath(recruiterId, "/status"));
    if (!fallback?.ok) {
      // Session routes can 404/race while Baileys boots; /live proves the bridge process.
      if (await bridgeIsLive(url)) {
        return { ready: false, bridge: true, pairing: "connecting" };
      }
      // Never report bridge:true just because WHATSAPP_BRIDGE_URL is set — that caused
      // the prod UI to hang on "Generating QR…" while the wa container was dead.
      return { ready: false, bridge: false, pairing: "unreachable" };
    }
    const body = (await fallback.json().catch(() => null)) as
      | { ready?: boolean; pairing?: string; phone?: string | null }
      | null;
    if (!body) {
      if (await bridgeIsLive(url)) {
        return { ready: false, bridge: true, pairing: "connecting" };
      }
      return { ready: false, bridge: false, pairing: "unreachable" };
    }
    return {
      ready: Boolean(body.ready),
      bridge: true,
      pairing: body.pairing,
      phone: body.phone ?? null,
    };
  }

  const body = (await response.json().catch(() => null)) as {
    ready?: boolean;
    pairing?: string;
    phone?: string | null;
    qr?: boolean;
    dataUrl?: string | null;
    payload?: string | null;
  } | null;
  if (!body) return { ready: false, bridge: false, pairing: "unreachable" };

  return {
    ready: Boolean(body.ready),
    bridge: true,
    pairing: body.pairing,
    phone: body.phone ?? null,
    qr: Boolean(body.qr),
    dataUrl: safeDataUrl(body.dataUrl),
    payload: safePayload(body.payload),
  };
}

export async function bridgeQr(recruiterId: string): Promise<Buffer | null> {
  const url = base();
  if (!url || !recruiterId) return null;
  const response = await bridgeFetch(sessionPath(recruiterId, "/qr"));
  if (!response || response.status === 204 || !response.ok) return null;
  const buffer = Buffer.from(await response.arrayBuffer());
  // PNG magic bytes
  if (buffer.length < 8 || buffer[0] !== 0x89 || buffer[1] !== 0x50) return null;
  return buffer;
}

export type WaChat = {
  id: string;
  name: string;
  last: string;
  messages: { fromMe: boolean; text: string; at: string }[];
};

export async function bridgeChats(recruiterId: string): Promise<WaChat[]> {
  const url = base();
  if (!url || !recruiterId) return [];
  const response = await bridgeFetch(sessionPath(recruiterId, "/conversations"));
  if (!response?.ok) return [];
  const body = (await response.json().catch(() => null)) as { chats?: WaChat[] } | null;
  return body?.chats ?? [];
}

export async function bridgeSend(
  recruiterId: string,
  to: string,
  text: string,
): Promise<boolean> {
  const url = base();
  if (!url || !recruiterId) return false;
  const response = await bridgeFetch(sessionPath(recruiterId, "/send"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ to, body: text, text }),
  });
  if (!response) return false;
  if (!response.ok) {
    // Surface bridge JSON when present (503 not ready, etc.) without throwing.
    await response.json().catch(() => null);
    return false;
  }
  return true;
}

export type BridgePresenceState = "composing" | "paused" | "available" | "unavailable";

export async function bridgePresence(
  recruiterId: string,
  to: string,
  state: BridgePresenceState = "composing",
): Promise<boolean> {
  const url = base();
  if (!url || !recruiterId) return false;
  const response = await bridgeFetch(sessionPath(recruiterId, "/presence"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ to, state }),
  });
  if (!response?.ok) return false;
  return true;
}

/** think → composing refresh (~4s) → paused → send. Caps match agent cadence. */
export async function bridgeSendWithCadence(
  recruiterId: string,
  to: string,
  text: string,
  cadence: { thinkMs?: number; typeMs?: number },
): Promise<boolean> {
  const thinkMs = Math.min(30_000, Math.max(0, cadence.thinkMs ?? 0));
  const typeMs = Math.min(12_000, Math.max(0, cadence.typeMs ?? 0));
  if (thinkMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, thinkMs));
  }
  if (typeMs > 0) {
    const started = Date.now();
    while (Date.now() - started < typeMs) {
      await bridgePresence(recruiterId, to, "composing");
      const remaining = typeMs - (Date.now() - started);
      if (remaining <= 0) break;
      await new Promise((resolve) => setTimeout(resolve, Math.min(4_000, remaining)));
    }
    await bridgePresence(recruiterId, to, "paused");
  }
  return bridgeSend(recruiterId, to, text);
}
