import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { composeFullName } from "@sazon/screening";
import { readSession } from "@/lib/auth";
import { clampCallDuration, parseCallStart } from "@/lib/calendar-slot";
import { createInterviewEvent } from "@/lib/google-calendar";
import { isAppCalendarId } from "@/lib/google-calendar-app";
import { getGoogleCred } from "@/lib/google-cred-store";
import { getCandidate, setCandidateInterviewSlot } from "@/lib/store";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const jar = await cookies();
  const session = await readSession(jar.get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });

  const candidate = await getCandidate(id);
  if (!candidate || candidate.recruiterId !== session.uid) {
    return NextResponse.json({ error: "missing" }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    start?: string;
    durationMinutes?: number;
    timeZone?: string;
  };
  const start = typeof body.start === "string" ? parseCallStart(body.start) : null;
  if (!start) return NextResponse.json({ error: "slot" }, { status: 400 });

  const durationMinutes = clampCallDuration(body.durationMinutes);
  const timeZone = typeof body.timeZone === "string" && body.timeZone.trim()
    ? body.timeZone.trim()
    : "Europe/Madrid";

  const accessToken = jar.get("hr_gcal")?.value?.trim();
  const cred = await getGoogleCred(session.uid);
  const recruiterEmail = session.email?.trim() || cred?.email?.trim() || "";
  if (!recruiterEmail) {
    return NextResponse.json({ error: "auth" }, { status: 401 });
  }

  const name = candidate.profile.fullName
    || composeFullName(candidate.profile.firstName, candidate.profile.lastName)
    || candidate.phone
    || candidate.id;

  const result = await createInterviewEvent({
    recruiterId: session.uid,
    recruiterEmail,
    accessToken: accessToken || cred?.accessToken,
    candidateName: name,
    candidateEmail: candidate.profile.email,
    candidateId: candidate.id,
    slot: start.toISOString(),
    durationMinutes,
    timeZone,
    kind: "call",
  });

  if (!result.ok) {
    const status = result.error === "token" || result.error === "auth" ? 401 : 502;
    return NextResponse.json({ error: result.error }, { status });
  }
  if (!isAppCalendarId(result.calendarId, recruiterEmail)) {
    return NextResponse.json({ error: "api" }, { status: 502 });
  }

  await setCandidateInterviewSlot(candidate.id, start.toISOString()).catch(() => undefined);

  return NextResponse.json({
    ok: true,
    eventId: result.eventId,
    calendarId: result.calendarId,
    summary: `Llamada — ${name}`,
    start: start.toISOString(),
    durationMinutes,
    htmlLink: result.htmlLink,
  });
}
