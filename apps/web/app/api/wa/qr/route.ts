import { NextResponse } from "next/server";
import { bridgeQr } from "@/lib/bridge";

export async function GET() {
  const png = await bridgeQr();
  if (!png?.length) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(png), {
    headers: { "content-type": "image/png", "cache-control": "no-store" },
  });
}
