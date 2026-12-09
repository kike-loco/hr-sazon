import { NextResponse } from "next/server";
import { bridgeChats, bridgeHealth } from "@/lib/bridge";

export async function GET() {
  const health = await bridgeHealth();
  return NextResponse.json({ ...health, chats: health.ready ? await bridgeChats() : [] });
}
