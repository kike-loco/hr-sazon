import { NextResponse } from "next/server";
import { bridgeHealth } from "@/lib/bridge";

export async function GET() {
  return NextResponse.json(await bridgeHealth());
}
