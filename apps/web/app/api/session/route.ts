import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { readSession, sessionFor, signSession } from "@/lib/auth";
import { deleteGoogleCred, getGoogleCred, saveGoogleCred } from "@/lib/google-cred-store";
import { isGoogleCredFresh } from "@/lib/google-calendar-status";
import { graphStudioUrl } from "@/lib/graph-access";
import { sessionFromIdToken } from "@/lib/google";

const GCAL_COOKIE = "hr_gcal";
const SESSION_MAX_AGE = 60 * 60 * 24 * 14;

function cookieSecure(): boolean {
  return process.env.E2E_AUTH !== "1" && process.env.NODE_ENV === "production";
}

function withSession(
  session: Awaited<ReturnType<typeof signSession>>,
  googleAccessToken?: string,
) {
  const response = NextResponse.json({ ok: true, calendar: Boolean(googleAccessToken) });
  response.cookies.set("hr_session", session, {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure(),
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  if (googleAccessToken) {
    response.cookies.set(GCAL_COOKIE, googleAccessToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: cookieSecure(),
      path: "/",
      maxAge: 60 * 55,
    });
  }
  return response;
}

export async function GET() {
  const jar = await cookies();
  const session = await readSession(jar.get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  const cookieToken = jar.get(GCAL_COOKIE)?.value?.trim() ?? "";
  const stored = cookieToken ? undefined : await getGoogleCred(session.uid);
  const hasCalendar = Boolean(cookieToken) || Boolean(stored?.accessToken && isGoogleCredFresh(stored.storedAt));
  const host = (await headers()).get("host") ?? "";
  return NextResponse.json({
    uid: session.uid,
    email: session.email,
    name: session.name,
    organizationId: session.organizationId,
    photoURL: session.photoURL ?? null,
    role: session.role ?? "reclutador",
    calendarConnected: hasCalendar,
    graphStudioUrl: graphStudioUrl(host),
  });
}

/** Update editable profile fields stored on the session cookie (name). */
export async function PATCH(request: Request) {
  const current = await readSession((await cookies()).get("hr_session")?.value);
  if (!current) return NextResponse.json({ error: "auth" }, { status: 401 });
  const body = (await request.json()) as { name?: string };
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return NextResponse.json({ error: "name" }, { status: 400 });
  const signed = await signSession({ ...current, name });
  const response = NextResponse.json({
    uid: current.uid,
    email: current.email,
    name,
    organizationId: current.organizationId,
    photoURL: current.photoURL ?? null,
    role: current.role ?? "reclutador",
  });
  response.cookies.set("hr_session", signed, {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure(),
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return response;
}

export async function POST(request: Request) {
  const body = (await request.json()) as {
    idToken?: string;
    googleAccessToken?: string;
    e2e?: boolean;
    as?: string;
  };
  if (body.e2e && process.env.E2E_AUTH === "1") {
    const uid = body.as === "other" ? "e2e-other" : "e2e";
    return withSession(await signSession(sessionFor(uid)));
  }
  if (!body.idToken) return NextResponse.json({ error: "auth" }, { status: 401 });
  try {
    const session = await sessionFromIdToken(body.idToken);
    const googleAccessToken = typeof body.googleAccessToken === "string"
      ? body.googleAccessToken.trim()
      : "";
    if (googleAccessToken) {
      await saveGoogleCred({
        recruiterId: session.uid,
        email: session.email,
        accessToken: googleAccessToken,
        storedAt: Date.now(),
      });
    }
    return withSession(await signSession(session), googleAccessToken || undefined);
  } catch {
    return NextResponse.json({ error: "auth" }, { status: 401 });
  }
}

export async function DELETE() {
  const jar = await cookies();
  const session = await readSession(jar.get("hr_session")?.value);
  if (session?.uid) {
    await deleteGoogleCred(session.uid).catch(() => undefined);
  }
  const response = NextResponse.json({ ok: true });
  response.cookies.set("hr_session", "", { httpOnly: true, path: "/", maxAge: 0 });
  response.cookies.set(GCAL_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}
