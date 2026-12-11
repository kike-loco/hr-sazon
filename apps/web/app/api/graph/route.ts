import { NextResponse } from "next/server";
import fallback from "@/lib/inbound-graph.json";

export const runtime = "nodejs";

function agentBase(): string {
  return (process.env.MASTRA_URL || process.env.AGENT_URL || "").replace(/\/$/, "");
}

export async function GET() {
  const base = agentBase();
  if (base) {
    try {
      const response = await fetch(`${base}/graph`, { cache: "no-store" });
      if (response.ok) {
        return NextResponse.json(await response.json());
      }
    } catch {
      /* fall through to static schema */
    }
  }
  return NextResponse.json(fallback);
}

export async function POST() {
  return NextResponse.json({ error: "frozen" }, { status: 405 });
}

export async function PUT() {
  return NextResponse.json({ error: "frozen" }, { status: 405 });
}

export async function DELETE() {
  return NextResponse.json({ error: "frozen" }, { status: 405 });
}
