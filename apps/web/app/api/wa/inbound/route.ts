import { NextResponse } from "next/server";
import { speak } from "@/lib/store";

export async function POST(request: Request) {
  const expected = process.env.WHATSAPP_BRIDGE_TOKEN ?? "";
  if (expected && request.headers.get("authorization") !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "auth" }, { status: 401 });
  }
  const body = (await request.json()) as { from?: string; text?: string };
  if (!body.from || body.text === undefined) return NextResponse.json({ error: "body" }, { status: 400 });
  const candidate = await speak(undefined, body.text, "whatsapp", body.from);
  const last = [...candidate.messages].reverse().find((message) => message.role === "assistant" && !message.revoked);
  const revoked = [...candidate.messages].reverse().find((message) => message.revoked);
  return NextResponse.json({
    reply: last?.body ?? "",
    revoke: revoked?.body,
    status: candidate.status,
  });
}
