import { NextResponse, type NextRequest } from "next/server";
import { readSession } from "./lib/auth";

const open = ["/login", "/chat", "/perfil"];

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // Next collects `/_not-found` during `next build`; never redirect it.
  if (path === "/_not-found" || path.startsWith("/_not-found/")) return NextResponse.next();
  if (open.some((item) => path === item || path.startsWith(`${item}/`))) return NextResponse.next();
  if (
    path.startsWith("/api/chat")
    || path.startsWith("/api/perfil")
    || path.startsWith("/api/wa/inbound")
    || path.startsWith("/api/session")
  ) {
    return NextResponse.next();
  }
  const session = await readSession(request.cookies.get("hr_session")?.value);
  if (session) return NextResponse.next();
  // /graphql is rewritten to /api/graphql — keep JSON 401 (not HTML login redirect).
  if (path.startsWith("/api/") || path === "/graphql" || path.startsWith("/graphql/")) {
    return NextResponse.json({ error: "auth" }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = { matcher: ["/((?!_next|_not-found|favicon.ico|logo.svg|icon.svg).*)"] };
