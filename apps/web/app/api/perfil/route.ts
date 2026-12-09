import { NextResponse } from "next/server";
import { byToken, saveForm } from "@/lib/store";
import type { Profile } from "@sazon/screening";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("t") ?? "";
  if (!token) return NextResponse.json({ error: "missing" }, { status: 404 });
  const candidate = await byToken(token);
  if (!candidate || !candidate.tokenActive) return NextResponse.json({ error: "missing" }, { status: 404 });
  return NextResponse.json({
    profile: candidate.profile,
    status: candidate.status,
    summary: candidate.summary,
  });
}

export async function POST(request: Request) {
  const body = (await request.json()) as { token?: string; profile?: Partial<Profile> };
  if (!body.token) return NextResponse.json({ error: "missing" }, { status: 404 });
  const saved = await saveForm(body.token, body.profile ?? {});
  if (!saved || saved === "dead") return NextResponse.json({ error: "missing" }, { status: 404 });
  return NextResponse.json({ status: saved.status, summary: saved.summary });
}
