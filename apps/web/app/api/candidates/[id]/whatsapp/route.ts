import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { getCandidate, messageOnWhatsApp } from "@/lib/store";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  const { id } = await context.params;
  const existing = await getCandidate(id);
  if (!existing || existing.recruiterId !== session.uid) return NextResponse.json({ error: "missing" }, { status: 404 });
  const body = (await request.json()) as { text?: string };
  const result = await messageOnWhatsApp(id, body.text ?? "");
  if ("error" in result) {
    const status = result.error === "missing" ? 404 : 400;
    return NextResponse.json({ error: result.error }, { status });
  }
  return NextResponse.json({
    candidate: result.candidate,
    sent: result.sent,
    pending: result.pending,
  });
}
