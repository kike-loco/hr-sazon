import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";

export const runtime = "nodejs";

function agentBase(): string {
  return (process.env.MASTRA_URL || process.env.AGENT_URL || "").replace(/\/$/, "");
}

export async function GET(request: Request) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });

  const base = agentBase();
  if (!base) return NextResponse.json({ runs: [] });

  const { searchParams } = new URL(request.url);
  const limit = searchParams.get("limit") ?? "40";
  try {
    const response = await fetch(`${base}/runs?limit=${encodeURIComponent(limit)}`, {
      cache: "no-store",
    });
    if (!response.ok) {
      return NextResponse.json({ error: "agent" }, { status: 502 });
    }
    return NextResponse.json(await response.json());
  } catch {
    return NextResponse.json({ error: "agent" }, { status: 502 });
  }
}
