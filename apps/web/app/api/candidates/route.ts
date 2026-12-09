import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { listCandidates, sweep } from "@/lib/store";

export async function GET() {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  await sweep();
  return NextResponse.json({ candidates: await listCandidates(session.uid) });
}
