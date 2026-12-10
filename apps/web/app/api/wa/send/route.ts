import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { bridgeSend } from "@/lib/bridge";

export async function POST(request: Request) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  const body = (await request.json()) as { to?: string; text?: string; body?: string };
  const text = body.body ?? body.text;
  if (!body.to || !text) return NextResponse.json({ error: "body" }, { status: 400 });
  const sent = await bridgeSend(session.uid, body.to, text);
  if (!sent) return NextResponse.json({ error: "send" }, { status: 503 });
  return NextResponse.json({ sent: true });
}
