import { NextResponse } from "next/server";
import { sessionFor, signSession } from "@/lib/auth";

/** Dev/E2E helper: mint a session cookie and bounce to the board. */
export async function GET(request: Request) {
  if (process.env.E2E_AUTH !== "1") {
    return NextResponse.json({ error: "auth" }, { status: 404 });
  }
  const url = new URL(request.url);
  const next = url.searchParams.get("next") || "/candidatos";
  const target = new URL(next, url.origin);
  if (target.origin !== url.origin) {
    return NextResponse.json({ error: "next" }, { status: 400 });
  }
  const response = NextResponse.redirect(target);
  response.cookies.set("hr_session", await signSession(sessionFor("e2e")), {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/",
    maxAge: 60 * 60 * 24,
  });
  return response;
}
