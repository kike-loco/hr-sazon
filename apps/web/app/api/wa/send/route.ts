import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";

export async function POST(request: Request) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  const url = process.env.WHATSAPP_BRIDGE_URL?.replace(/\/$/, "");
  if (!url) return NextResponse.json({ error: "bridge" }, { status: 503 });
  const body = (await request.json()) as { to?: string; text?: string };
  const token = process.env.WHATSAPP_BRIDGE_TOKEN ?? "";
  const response = await fetch(`${url}/send`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ to: body.to, text: body.text }),
  }).catch(() => null);
  if (!response?.ok) return NextResponse.json({ error: "send" }, { status: 503 });
  return NextResponse.json({ sent: true });
}
