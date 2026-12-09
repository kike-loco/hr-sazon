import { NextResponse } from "next/server";
import graph from "@/lib/mastra-graph.json";

export async function GET() {
  return NextResponse.json(graph);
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
