function base() {
  return process.env.WHATSAPP_BRIDGE_URL?.replace(/\/$/, "") ?? "";
}

function headers(): HeadersInit {
  const token = process.env.WHATSAPP_BRIDGE_TOKEN ?? "";
  return token ? { authorization: `Bearer ${token}` } : {};
}

export async function bridgeHealth(): Promise<{ ready: boolean; bridge: boolean }> {
  const url = base();
  if (!url) return { ready: false, bridge: false };
  const response = await fetch(`${url}/health`, { headers: headers(), cache: "no-store" }).catch(() => null);
  if (!response?.ok) return { ready: false, bridge: false };
  const body = (await response.json()) as { ready?: boolean };
  return { ready: Boolean(body.ready), bridge: true };
}

export async function bridgeQr(): Promise<Buffer | null> {
  const url = base();
  if (!url) return null;
  const response = await fetch(`${url}/qr`, { headers: headers(), cache: "no-store" }).catch(() => null);
  if (!response || response.status === 204 || !response.ok) return null;
  return Buffer.from(await response.arrayBuffer());
}

export type WaChat = { id: string; name: string; last: string; messages: { fromMe: boolean; text: string; at: string }[] };

export async function bridgeChats(): Promise<WaChat[]> {
  const url = base();
  if (!url) return [];
  const response = await fetch(`${url}/conversations`, { headers: headers(), cache: "no-store" }).catch(() => null);
  if (!response?.ok) return [];
  const body = (await response.json()) as { chats?: WaChat[] };
  return body.chats ?? [];
}
