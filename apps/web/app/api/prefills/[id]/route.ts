import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isStatus } from "@sazon/screening";
import { readSession } from "@/lib/auth";
import { deletePrefill, updatePrefill } from "@/lib/prefills-store";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  const { id } = await ctx.params;
  if (!id) return NextResponse.json({ error: "id" }, { status: 400 });

  const body = (await request.json()) as {
    status?: string;
    textEn?: string;
    textEs?: string;
  };
  if (body.status !== undefined && !isStatus(body.status)) {
    return NextResponse.json({ error: "status" }, { status: 400 });
  }

  const prefill = await updatePrefill(id, {
    status: body.status && isStatus(body.status) ? body.status : undefined,
    textEn: typeof body.textEn === "string" ? body.textEn : undefined,
    textEs: typeof body.textEs === "string" ? body.textEs : undefined,
  });
  if (!prefill) return NextResponse.json({ error: "missing" }, { status: 404 });
  return NextResponse.json({ prefill });
}

export async function DELETE(_request: Request, ctx: Ctx) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  const { id } = await ctx.params;
  if (!id) return NextResponse.json({ error: "id" }, { status: 400 });
  const ok = await deletePrefill(id);
  if (!ok) return NextResponse.json({ error: "missing" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
