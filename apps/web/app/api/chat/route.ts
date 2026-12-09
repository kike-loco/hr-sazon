import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { speak } from "@/lib/store";

export async function POST(request: Request) {
  const body = (await request.json()) as { message?: string; candidateId?: string };
  const text = (body.message ?? "").toString();
  const session = await readSession((await cookies()).get("hr_session")?.value);
  const owner = session
    ? {
        recruiterId: session.uid,
        organizationId: session.organizationId,
        invitedBy: { uid: session.uid, email: session.email, name: session.name },
      }
    : undefined;
  const candidate = await speak(body.candidateId, text, "web", undefined, owner);
  return NextResponse.json({
    candidateId: candidate.id,
    status: candidate.status,
    messages: candidate.messages,
    summary: candidate.summary,
  });
}
