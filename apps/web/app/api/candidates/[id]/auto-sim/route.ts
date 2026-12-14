import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { getCandidate, sweep, writeCandidateForSim } from "@/lib/store";

async function owned(id: string) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return { error: NextResponse.json({ error: "auth" }, { status: 401 }) };
  const candidate = await getCandidate(id);
  if (!candidate || candidate.recruiterId !== session.uid) {
    return { error: NextResponse.json({ error: "missing" }, { status: 404 }) };
  }
  return { candidate, session };
}

/**
 * Auto-mode simulation helpers (owned candidates only):
 * - backdateUser: shift last user message by hoursAgo
 * - sweep: run silence/auto sweep with optional now ISO
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const found = await owned(id);
  if (found.error) return found.error;
  const body = (await request.json()) as {
    action?: string;
    hoursAgo?: number;
    now?: string;
  };

  if (body.action === "backdateUser") {
    const hours = Number(body.hoursAgo);
    if (!Number.isFinite(hours) || hours <= 0) {
      return NextResponse.json({ error: "hoursAgo" }, { status: 400 });
    }
    const at = new Date(Date.now() - hours * 3_600_000).toISOString();
    const messages = [...found.candidate.messages];
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === "user") {
        messages[i] = { ...messages[i], at };
        break;
      }
    }
    const next = await writeCandidateForSim({
      ...found.candidate,
      messages,
      updatedAt: new Date().toISOString(),
    });
    return NextResponse.json({ candidate: next });
  }

  if (body.action === "sweep") {
    const now = body.now ? new Date(body.now) : new Date();
    if (Number.isNaN(now.getTime())) {
      return NextResponse.json({ error: "now" }, { status: 400 });
    }
    const moved = await sweep(now);
    const candidate = await getCandidate(id);
    return NextResponse.json({ moved, candidate });
  }

  return NextResponse.json({ error: "action" }, { status: 400 });
}
