import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ORGANIZATION_ID, readSession } from "@/lib/auth";
import { receiveWhatsAppMessage } from "@/lib/store";
import { ALLOW_WA_SIMULATE } from "@/lib/wa-simulate";

export const runtime = "nodejs";

/**
 * Localhost-only inbound simulator. Reuses the same store/agent path as
 * /api/wa/inbound, but authenticates via hr_session instead of the bridge token.
 * Tree-shaken / 404 when NEXT_PUBLIC_ALLOW_WA_SIMULATE != 1.
 */
export async function POST(request: Request) {
  if (!ALLOW_WA_SIMULATE) {
    return NextResponse.json({ error: "disabled" }, { status: 404 });
  }
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    from?: string;
    text?: string;
  } | null;
  if (!body?.from?.trim() || typeof body.text !== "string") {
    return NextResponse.json({ error: "body" }, { status: 400 });
  }

  let candidate;
  try {
    candidate = await receiveWhatsAppMessage(body.from.trim(), body.text, {
      recruiterId: session.uid,
      organizationId: ORGANIZATION_ID,
    });
  } catch {
    return NextResponse.json({ error: "phone" }, { status: 400 });
  }

  return NextResponse.json({
    reply: "",
    status: candidate.status,
    candidateId: candidate.id,
  });
}
