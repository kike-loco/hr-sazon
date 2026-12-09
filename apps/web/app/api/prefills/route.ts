import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isStatus } from "@sazon/screening";
import { readSession } from "@/lib/auth";
import { createPrefill, listPrefills } from "@/lib/prefills-store";

export async function GET() {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  const prefills = await listPrefills();
  return NextResponse.json({ prefills });
}

export async function POST(request: Request) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  const body = (await request.json()) as {
    status?: string;
    textEn?: string;
    textEs?: string;
  };
  if (!isStatus(body.status)) {
    return NextResponse.json({ error: "status" }, { status: 400 });
  }
  const textEn = typeof body.textEn === "string" ? body.textEn : "";
  const textEs = typeof body.textEs === "string" ? body.textEs : "";
  if (!textEn.trim() && !textEs.trim()) {
    return NextResponse.json({ error: "text" }, { status: 400 });
  }
  const prefill = await createPrefill({
    status: body.status,
    textEn,
    textEs,
  });
  return NextResponse.json({ prefill }, { status: 201 });
}
