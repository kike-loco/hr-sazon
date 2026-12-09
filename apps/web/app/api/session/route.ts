import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession, sessionFor, signSession } from "@/lib/auth";
import { sessionFromIdToken } from "@/lib/google";

function withSession(session: Awaited<ReturnType<typeof signSession>>) {
  const response = NextResponse.json({ ok: true });
  response.cookies.set("hr_session", session, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.E2E_AUTH !== "1" && process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return response;
}

export async function GET() {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  return NextResponse.json({
    email: session.email,
    name: session.name,
    organizationId: session.organizationId,
    photoURL: session.photoURL ?? null,
    role: session.role ?? "reclutador",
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
    email: current.email,
    name,
    organizationId: current.organizationId,
    photoURL: current.photoURL ?? null,
    role: current.role ?? "reclutador",
  });
  response.cookies.set("hr_session", signed, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.E2E_AUTH !== "1" && process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return response;
}

export async function POST(request: Request) {
  const body = (await request.json()) as { idToken?: string; e2e?: boolean; as?: string };
  if (body.e2e && process.env.E2E_AUTH === "1") {
    const uid = body.as === "other" ? "e2e-other" : "e2e";
    return withSession(await signSession(sessionFor(uid)));
  }
  if (!body.idToken) return NextResponse.json({ error: "auth" }, { status: 401 });
  try {
    return withSession(await signSession(await sessionFromIdToken(body.idToken)));
  } catch {
    return NextResponse.json({ error: "auth" }, { status: 401 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set("hr_session", "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}
