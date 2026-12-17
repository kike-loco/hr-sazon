import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { listUpcomingEvents } from "@/lib/google-calendar";
import { getGoogleCred, saveGoogleCred } from "@/lib/google-cred-store";

export async function GET() {
  const jar = await cookies();
  const session = await readSession(jar.get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });

  const accessToken = jar.get("hr_gcal")?.value?.trim();
  const result = await listUpcomingEvents({
    recruiterId: session.uid,
    recruiterEmail: session.email,
    accessToken: accessToken || undefined,
    maxResults: 16,
  });
  if (!result.ok) {
    const status = result.error === "token" || result.error === "auth" ? 401 : 502;
    return NextResponse.json({ error: result.error, events: [] }, { status });
  }
  if (accessToken) {
    const existing = await getGoogleCred(session.uid);
    if (!existing?.accessToken) {
      await saveGoogleCred({
        recruiterId: session.uid,
        email: session.email,
        accessToken,
        storedAt: Date.now(),
      }).catch(() => undefined);
    }
  }
  return NextResponse.json({
    events: result.events,
    email: session.email,
    calendarId: result.calendarId,
  });
}
