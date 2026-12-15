import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { createManualCandidate, listCandidates, sweep } from "@/lib/store";

export async function GET() {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  await sweep();
  return NextResponse.json({ candidates: await listCandidates(session.uid) });
}

export async function POST(request: Request) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  const body = (await request.json()) as {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
  };
  const candidate = await createManualCandidate(
    {
      firstName: body.firstName ?? "",
      lastName: body.lastName ?? "",
      email: body.email ?? "",
      phone: body.phone,
    },
    session,
  );
  if (!candidate) return NextResponse.json({ error: "fields" }, { status: 400 });
  return NextResponse.json({ candidate });
}
