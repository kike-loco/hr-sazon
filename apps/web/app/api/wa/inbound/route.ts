import { NextResponse } from "next/server";
import { ORGANIZATION_ID } from "@/lib/auth";
import { receiveWhatsAppMessage } from "@/lib/store";

export async function POST(request: Request) {
  const expected = process.env.WHATSAPP_BRIDGE_TOKEN ?? "";
  if (!expected || request.headers.get("authorization") !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "auth" }, { status: 401 });
  }
  const body = (await request.json()) as { from?: string; text?: string; recruiterId?: string };
  if (!body.from || body.text === undefined) return NextResponse.json({ error: "body" }, { status: 400 });
  if (!body.recruiterId?.trim()) return NextResponse.json({ error: "recruiterId" }, { status: 400 });

  const recruiterId = body.recruiterId.trim();
  let candidate;
  try {
    candidate = await receiveWhatsAppMessage(body.from, body.text, {
      recruiterId,
      organizationId: ORGANIZATION_ID,
    });
  } catch {
    return NextResponse.json({ error: "phone" }, { status: 400 });
  }

  if (candidate.recruiterId && candidate.recruiterId !== recruiterId) {
    return NextResponse.json({ reply: "", status: candidate.status });
  }

  // Auto-reply is applied inside receiveWhatsAppMessage (agent + WA bridge).
  return NextResponse.json({
    reply: "",
    status: candidate.status,
  });
}
