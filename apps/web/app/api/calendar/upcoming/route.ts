import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { listUpcomingEvents } from "@/lib/google-calendar";

export async function GET() {
  const jar = await cookies();
  const session = await readSession(jar.get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });

  const accessToken = jar.get("hr_gcal")?.value;
  const result = await listUpcomingEvents({
    recruiterId: session.uid,
    accessToken: accessToken || undefined,
    maxResults: 16,
  });
  if (!result.ok) {
    const status = result.error === "token" || result.error === "auth" ? 401 : 502;
    return NextResponse.json({ error: result.error, events: [] }, { status });
  }
  return NextResponse.json({
    events: result.events,
    email: session.email,
  });
}
