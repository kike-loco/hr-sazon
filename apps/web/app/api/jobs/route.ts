import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { isEmploymentTypeInput, isJobStatus } from "@/lib/jobs";
import { createJob, listJobs } from "@/lib/jobs-store";

export async function GET() {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
  const jobs = await listJobs();
  return NextResponse.json({ jobs });
}

export async function POST(request: Request) {
  const session = await readSession((await cookies()).get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });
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
  if ("employmentType" in body && !isEmploymentTypeInput(body.employmentType)) {
    return NextResponse.json({ error: "employmentType" }, { status: 400 });
  }
  const job = await createJob({
    title: typeof body.title === "string" ? body.title : "",
    jdUrl: typeof body.jdUrl === "string" ? body.jdUrl : "",
    contact: typeof body.contact === "string" ? body.contact : "",
    location: typeof body.location === "string" ? body.location : "",
    employmentType: typeof body.employmentType === "string" ? body.employmentType : "",
    notes: typeof body.notes === "string" ? body.notes : "",
    status: isJobStatus(body.status) ? body.status : "open",
    requiredFields: Array.isArray(body.requiredFields) ? body.requiredFields : undefined,
  });
  if (!job) return NextResponse.json({ error: "fields" }, { status: 400 });
  return NextResponse.json({ job }, { status: 201 });
}
