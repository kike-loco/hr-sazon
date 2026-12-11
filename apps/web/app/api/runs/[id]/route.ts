import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";

export const runtime = "nodejs";

function agentBase(): string {
  return (process.env.MASTRA_URL || process.env.AGENT_URL || "").replace(/\/$/, "");
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });

  const { id } = await context.params;
  const base = agentBase();
  if (!base) return NextResponse.json({ error: "missing" }, { status: 404 });

  try {
    const response = await fetch(`${base}/runs/${encodeURIComponent(id)}`, {
      cache: "no-store",
    });
    if (response.status === 404) {
      return NextResponse.json({ error: "missing" }, { status: 404 });
    }
    if (!response.ok) {
      return NextResponse.json({ error: "agent" }, { status: 502 });
    }
    return NextResponse.json(await response.json());
  } catch {
    return NextResponse.json({ error: "agent" }, { status: 502 });
  }
}
