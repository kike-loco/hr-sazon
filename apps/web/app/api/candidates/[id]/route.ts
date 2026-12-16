import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  isGenderOption,
  isSalaryCurrency,
  isStatus,
  normalizeRequiredProfileFields,
  type Profile,
  type SalaryCurrency,
  type Status,
} from "@sazon/screening";
import { readSession } from "@/lib/auth";
import { requiresDiscardReason } from "@/lib/status";
import {
  assignCandidateJob,
  deleteCandidate,
  getCandidate,
  moveCandidate,
  setCandidateAutoMode,
  setCandidateRequiredFields,
  updateCandidateFicha,
} from "@/lib/store";

async function owned(id: string) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return { error: NextResponse.json({ error: "auth" }, { status: 401 }) };
  const candidate = await getCandidate(id);
  if (!candidate || candidate.recruiterId !== session.uid) {
    return { error: NextResponse.json({ error: "missing" }, { status: 404 }) };
  }
  return { candidate };
}

function assignErrorResponse(error: "missing" | "job_unavailable") {
  if (error === "job_unavailable") {
    return NextResponse.json({ error: "job_unavailable" }, { status: 400 });
  }
  return NextResponse.json({ error: "missing" }, { status: 404 });
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const found = await owned(id);
  if (found.error) return found.error;
  return NextResponse.json({ candidate: found.candidate });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const found = await owned(id);
  if (found.error) return found.error;
  const result = await deleteCandidate(id);
  if (!result.ok) return NextResponse.json({ error: "missing" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const found = await owned(id);
  if (found.error) return found.error;
  const body = (await request.json()) as {
    status?: Status;
    manualReason?: string;
    jobId?: string | null;
    autoMode?: boolean;
    firstName?: string;
    lastName?: string;
    pronouns?: string | null;
    gender?: string | null;
    notes?: string;
    salaryExpectation?: number | string | null;
    salaryCurrency?: SalaryCurrency | string | null;
    requiredProfileFields?: unknown;
    requiredFields?: unknown;
  };

  const hasRequiredToggles = "requiredProfileFields" in body;
  const hasJobRequiredFields = "requiredFields" in body;

  const autoModeOnly = typeof body.autoMode === "boolean"
    && body.status === undefined
    && !("jobId" in body)
    && body.firstName === undefined && body.lastName === undefined
    && body.pronouns === undefined && body.gender === undefined
    && body.notes === undefined && body.salaryExpectation === undefined
    && body.salaryCurrency === undefined
    && !hasRequiredToggles
    && !hasJobRequiredFields;
  if (autoModeOnly) {
    const updated = await setCandidateAutoMode(id, body.autoMode!);
    if (!updated.ok) return NextResponse.json({ error: "missing" }, { status: 404 });
    return NextResponse.json({ candidate: updated.candidate });
  }

  if ("jobId" in body && body.status === undefined
    && body.firstName === undefined && body.lastName === undefined
    && body.pronouns === undefined && body.gender === undefined
    && body.notes === undefined && body.salaryExpectation === undefined
    && body.salaryCurrency === undefined
    && body.autoMode === undefined
    && !hasRequiredToggles
    && !hasJobRequiredFields) {
    const jobId = body.jobId === null || body.jobId === "" ? null : String(body.jobId);
    const assigned = await assignCandidateJob(id, jobId);
    if (!assigned.ok) return assignErrorResponse(assigned.error);
    return NextResponse.json({ candidate: assigned.candidate });
  }

  if (hasJobRequiredFields && body.status === undefined
    && body.firstName === undefined && body.lastName === undefined
    && body.pronouns === undefined && body.gender === undefined
    && body.notes === undefined && body.salaryExpectation === undefined
    && body.salaryCurrency === undefined
    && body.autoMode === undefined
    && !hasRequiredToggles) {
    if ("jobId" in body) {
      const jobId = body.jobId === null || body.jobId === "" ? null : String(body.jobId);
      const assigned = await assignCandidateJob(id, jobId);
      if (!assigned.ok) return assignErrorResponse(assigned.error);
    }
    const updated = await setCandidateRequiredFields(id, body.requiredFields);
    if (!updated.ok) return NextResponse.json({ error: "job" }, { status: 400 });
    return NextResponse.json({ candidate: updated.candidate });
  }

  // Combined jobId + autoMode (no status / ficha): apply both.
  if ("jobId" in body && body.status === undefined
    && body.firstName === undefined && body.lastName === undefined
    && body.pronouns === undefined && body.gender === undefined
    && body.notes === undefined && body.salaryExpectation === undefined
    && body.salaryCurrency === undefined
    && typeof body.autoMode === "boolean") {
    const jobId = body.jobId === null || body.jobId === "" ? null : String(body.jobId);
    const assigned = await assignCandidateJob(id, jobId);
    if (!assigned.ok) return assignErrorResponse(assigned.error);
    const updated = await setCandidateAutoMode(id, body.autoMode);
    if (!updated.ok) return NextResponse.json({ error: "missing" }, { status: 404 });
    return NextResponse.json({ candidate: updated.candidate });
  }

  const fichaPatch: Partial<Profile> = {};
  let hasFicha = false;
  if (body.firstName !== undefined) {
    fichaPatch.firstName = String(body.firstName);
    hasFicha = true;
  }
  if (body.lastName !== undefined) {
    fichaPatch.lastName = String(body.lastName);
    hasFicha = true;
  }
  if (body.pronouns !== undefined) {
    fichaPatch.pronouns = body.pronouns === null ? undefined : String(body.pronouns);
    hasFicha = true;
  }
  if (body.gender !== undefined) {
    if (body.gender === null || body.gender === "") {
      fichaPatch.gender = undefined;
    } else if (isGenderOption(body.gender) || String(body.gender).trim()) {
      fichaPatch.gender = String(body.gender).trim();
    } else {
      return NextResponse.json({ error: "gender" }, { status: 400 });
    }
    hasFicha = true;
  }
  if (body.notes !== undefined) {
    fichaPatch.notes = String(body.notes);
    hasFicha = true;
  }
  if (body.salaryExpectation !== undefined) {
    if (body.salaryExpectation === null || body.salaryExpectation === "") {
      fichaPatch.salaryExpectation = undefined;
    } else {
      const amount = Number(body.salaryExpectation);
      if (!Number.isFinite(amount) || amount < 0) {
        return NextResponse.json({ error: "salary" }, { status: 400 });
      }
      fichaPatch.salaryExpectation = amount;
    }
    hasFicha = true;
  }
  if (body.salaryCurrency !== undefined) {
    if (body.salaryCurrency === null || body.salaryCurrency === "") {
      fichaPatch.salaryCurrency = undefined;
    } else if (!isSalaryCurrency(body.salaryCurrency)) {
      return NextResponse.json({ error: "currency" }, { status: 400 });
    } else {
      fichaPatch.salaryCurrency = body.salaryCurrency;
    }
    hasFicha = true;
  }
  if ((hasFicha || hasRequiredToggles) && body.status === undefined) {
    const requiredProfileFields = hasRequiredToggles
      ? normalizeRequiredProfileFields(body.requiredProfileFields)
      : undefined;
    const updated = await updateCandidateFicha(
      id,
      fichaPatch,
      hasRequiredToggles ? { requiredProfileFields } : undefined,
    );
    if (!updated.ok) return NextResponse.json({ error: "missing" }, { status: 404 });
    return NextResponse.json({ candidate: updated.candidate });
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
    if (!withJob.ok) return assignErrorResponse(withJob.error);
  }
  if (typeof body.autoMode === "boolean") {
    const toggled = await setCandidateAutoMode(id, body.autoMode);
    if (!toggled.ok) return NextResponse.json({ error: "missing" }, { status: 404 });
  }
  const result = await moveCandidate(id, body.status, body.manualReason?.trim());
  if (!result.ok) {
    if (result.error === "job") {
      return NextResponse.json({ error: "job" }, { status: 400 });
    }
    if (result.error === "required_fields") {
      return NextResponse.json(
        { error: "required_fields", missing: result.missing ?? [] },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: "missing" }, { status: 404 });
  }
  return NextResponse.json({ candidate: result.candidate });
}
