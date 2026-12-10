import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { bridgeHealth } from "@/lib/bridge";

export async function GET() {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  return NextResponse.json(await bridgeHealth(session.uid));
}
