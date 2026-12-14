import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { getCandidate, postInAppMessage } from "@/lib/store";

async function owned(id: string) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return { error: NextResponse.json({ error: "auth" }, { status: 401 }) };
  const candidate = await getCandidate(id);
  if (!candidate || candidate.recruiterId !== session.uid) {
    return { error: NextResponse.json({ error: "missing" }, { status: 404 }) };
  }
  return { candidate };
}

/** In-app CD/RC message (Auto Mode simulation; no WhatsApp). */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const found = await owned(id);
  if (found.error) return found.error;
  const body = (await request.json()) as { role?: string; text?: string };
  const role = body.role === "assistant" ? "assistant" : body.role === "user" ? "user" : null;
  if (!role) return NextResponse.json({ error: "role" }, { status: 400 });
  const result = await postInAppMessage(id, { role, text: String(body.text ?? "") });
  if (!result.ok) {
    const status = result.error === "empty" ? 400 : 404;
    return NextResponse.json({ error: result.error }, { status });
  }
  return NextResponse.json({
    candidate: result.candidate,
    reply: result.reply,
  });
}
