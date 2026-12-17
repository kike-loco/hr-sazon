import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { isEmploymentTypeInput, isJobStatus } from "@/lib/jobs";
import { deleteJob, updateJob } from "@/lib/jobs-store";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  const { id } = await ctx.params;
  if (!id) return NextResponse.json({ error: "id" }, { status: 400 });

  const body = (await request.json()) as {
    title?: string;
    jdUrl?: string;
    contact?: string;
    location?: string;
    employmentType?: string;
    notes?: string;
    status?: string;
    requiredFields?: unknown;
  };

  if ("status" in body && body.status !== undefined && !isJobStatus(body.status)) {
    return NextResponse.json({ error: "status" }, { status: 400 });
  }
  if ("employmentType" in body && !isEmploymentTypeInput(body.employmentType)) {
    return NextResponse.json({ error: "employmentType" }, { status: 400 });
  }

  const job = await updateJob(id, {
    title: typeof body.title === "string" ? body.title : undefined,
    jdUrl: typeof body.jdUrl === "string" ? body.jdUrl : undefined,
    contact: typeof body.contact === "string" ? body.contact : undefined,
    location: typeof body.location === "string" ? body.location : undefined,
    employmentType: typeof body.employmentType === "string" ? body.employmentType : undefined,
    notes: typeof body.notes === "string" ? body.notes : undefined,
    status: isJobStatus(body.status) ? body.status : undefined,
    requiredFields: Array.isArray(body.requiredFields) ? body.requiredFields : undefined,
  });
  if (!job) return NextResponse.json({ error: "missing" }, { status: 404 });
  return NextResponse.json({ job });
}

export async function DELETE(_request: Request, ctx: Ctx) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  const { id } = await ctx.params;
  if (!id) return NextResponse.json({ error: "id" }, { status: 400 });
  const ok = await deleteJob(id);
  if (!ok) return NextResponse.json({ error: "missing" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
