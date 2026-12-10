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

export type BridgeSessionStatus = {
  ready: boolean;
  bridge: boolean;
  pairing?: string;
  phone?: string | null;
  qr?: boolean;
  dataUrl?: string | null;
};

export async function bridgeHealth(recruiterId: string): Promise<BridgeSessionStatus> {
  const url = base();
  if (!url || !recruiterId) return { ready: false, bridge: false };
  // Prefer qr.json so the UI can paint a real QR without a second round-trip.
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
  };
  return {
    ready: Boolean(body.ready),
    bridge: true,
    pairing: body.pairing,
    phone: body.phone ?? null,
    qr: Boolean(body.qr),
    dataUrl: typeof body.dataUrl === "string" ? body.dataUrl : null,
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
  return Buffer.from(await response.arrayBuffer());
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
  return Boolean(response?.ok);
}
