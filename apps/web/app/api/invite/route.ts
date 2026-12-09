import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { inviteCandidate } from "@/lib/store";

export async function POST(request: Request) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  const body = (await request.json()) as { phone?: string };
  const result = await inviteCandidate(body.phone ?? "", session);
  if (!result) return NextResponse.json({ error: "phone" }, { status: 400 });
  return NextResponse.json({
    candidate: result.candidate,
    sent: result.sent,
    pending: result.candidate.invitePending === true,
  });
}
