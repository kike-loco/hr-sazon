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
  bridge: boolean;
  pairing?: string;
  phone?: string | null;
  qr?: boolean;
  dataUrl?: string | null;
  payload?: string | null;
};

export async function bridgeHealth(recruiterId: string): Promise<BridgeSessionStatus> {
  const url = base();
  if (!url || !recruiterId) return { ready: false, bridge: false };
  const response = await fetch(sessionPath(recruiterId, "/qr.json"), {
    headers: headers(),
    cache: "no-store",
  }).catch(() => null);
  if (!response?.ok) {
    const fallback = await fetch(sessionPath(recruiterId, "/status"), {
      headers: headers(),
      cache: "no-store",
    }).catch(() => null);
    if (!fallback?.ok) return { ready: false, bridge: Boolean(url) };
    const body = (await fallback.json()) as { ready?: boolean; pairing?: string; phone?: string | null };
    return {
      ready: Boolean(body.ready),
      bridge: true,
      pairing: body.pairing,
      phone: body.phone ?? null,
    };
  }
  const body = (await response.json()) as {
    ready?: boolean;
    pairing?: string;
    phone?: string | null;
    qr?: boolean;
    dataUrl?: string | null;
    payload?: string | null;
  };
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
  const response = await fetch(sessionPath(recruiterId, "/qr"), {
    headers: headers(),
    cache: "no-store",
  }).catch(() => null);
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
  const response = await fetch(sessionPath(recruiterId, "/conversations"), {
    headers: headers(),
    cache: "no-store",
  }).catch(() => null);
  if (!response?.ok) return [];
  const body = (await response.json()) as { chats?: WaChat[] };
  return body.chats ?? [];
}

export async function bridgeSend(
  recruiterId: string,
  to: string,
  text: string,
): Promise<boolean> {
  const url = base();
  if (!url || !recruiterId) return false;
  const response = await fetch(sessionPath(recruiterId, "/send"), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers(),
    },
    body: JSON.stringify({ to, body: text, text }),
  }).catch(() => null);
  if (!response) return false;
  if (!response.ok) {
    // Surface bridge JSON when present (503 not ready, etc.) without throwing.
    await response.json().catch(() => null);
    return false;
  }
  return true;
}
