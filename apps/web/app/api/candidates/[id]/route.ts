import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { isStatus, type Status } from "@sazon/screening";
import { readSession } from "@/lib/auth";
import { requiresDiscardReason } from "@/lib/status";
import { assignCandidateJob, getCandidate, moveCandidate } from "@/lib/store";

async function owned(id: string) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return { error: NextResponse.json({ error: "auth" }, { status: 401 }) };
  const candidate = await getCandidate(id);
  if (!candidate || candidate.recruiterId !== session.uid) {
    return { error: NextResponse.json({ error: "missing" }, { status: 404 }) };
  }
  return { candidate };
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const found = await owned(id);
  if (found.error) return found.error;
  return NextResponse.json({ candidate: found.candidate });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const found = await owned(id);
  if (found.error) return found.error;
  const body = (await request.json()) as {
    status?: Status;
    manualReason?: string;
    jobId?: string | null;
  };

  if ("jobId" in body && body.status === undefined) {
    const jobId = body.jobId === null || body.jobId === "" ? null : String(body.jobId);
    const candidate = await assignCandidateJob(id, jobId);
    if (!candidate) return NextResponse.json({ error: "missing" }, { status: 404 });
    return NextResponse.json({ candidate });
  }

  if (!body.status || !isStatus(body.status)) {
    return NextResponse.json({ error: "status" }, { status: 400 });
  }
  if (requiresDiscardReason(body.status) && !(body.manualReason ?? "").trim()) {
    return NextResponse.json({ error: "reason" }, { status: 400 });
  }
  if ("jobId" in body) {
    const jobId = body.jobId === null || body.jobId === "" ? null : String(body.jobId);
    const withJob = await assignCandidateJob(id, jobId);
    if (!withJob) return NextResponse.json({ error: "missing" }, { status: 404 });
  }
  const result = await moveCandidate(id, body.status, body.manualReason?.trim());
  if (!result.ok) {
    if (result.error === "job") {
      return NextResponse.json({ error: "job" }, { status: 400 });
    }
    return NextResponse.json({ error: "missing" }, { status: 404 });
  }
  return NextResponse.json({ candidate: result.candidate });
}
