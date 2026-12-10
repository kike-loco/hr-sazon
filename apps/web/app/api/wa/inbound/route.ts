import { NextResponse } from "next/server";
import { ORGANIZATION_ID } from "@/lib/auth";
import { speak } from "@/lib/store";

export async function POST(request: Request) {
  const expected = process.env.WHATSAPP_BRIDGE_TOKEN ?? "";
  if (!expected || request.headers.get("authorization") !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "auth" }, { status: 401 });
  }
  const body = (await request.json()) as { from?: string; text?: string; recruiterId?: string };
  if (!body.from || body.text === undefined) return NextResponse.json({ error: "body" }, { status: 400 });
  if (!body.recruiterId?.trim()) return NextResponse.json({ error: "recruiterId" }, { status: 400 });

  const recruiterId = body.recruiterId.trim();
  const candidate = await speak(undefined, body.text, "whatsapp", body.from, {
    recruiterId,
    organizationId: ORGANIZATION_ID,
  });

  if (candidate.recruiterId && candidate.recruiterId !== recruiterId) {
    return NextResponse.json({ reply: "", status: candidate.status });
  }

  const last = [...candidate.messages].reverse().find((message) => message.role === "assistant" && !message.revoked);
  const revoked = [...candidate.messages].reverse().find((message) => message.revoked);
  return NextResponse.json({
    reply: last?.body ?? "",
    revoke: revoked?.body,
    status: candidate.status,
  });
}
