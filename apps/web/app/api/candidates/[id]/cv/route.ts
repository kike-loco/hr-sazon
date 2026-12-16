import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import {
  CV_MAX_BYTES,
  readCandidateCvFile,
  saveCandidateCvFile,
} from "@/lib/cv-storage";
import { validateCvBuffer } from "@/lib/cv-validate";
import { getCandidate, updateCandidateCv } from "@/lib/store";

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

  const stored = await readCandidateCvFile(found.candidate.cvUrl);
  if (!stored.ok) {
    const status = stored.error === "storage" ? 503 : 404;
    return NextResponse.json({ error: stored.error }, { status });
  }

  return new NextResponse(new Uint8Array(stored.bytes), {
    status: 200,
    headers: {
      "content-type": stored.contentType,
      "content-disposition": `attachment; filename="${stored.fileName.replace(/"/g, "")}"`,
      "cache-control": "private, no-store",
    },
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const found = await owned(id);
  if (found.error) return found.error;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "form" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file" }, { status: 400 });
  }
  if (file.size > CV_MAX_BYTES) {
    return NextResponse.json({ error: "size" }, { status: 400 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const content = validateCvBuffer(file.name || "cv.pdf", bytes);
  if (!content.ok) {
    return NextResponse.json(
      {
        error: "content",
        reason: content.reason,
        score: content.score,
        message: "el archivo no parece un CV; sube un PDF de currículum",
      },
      { status: 400 },
    );
  }

  const saved = await saveCandidateCvFile(id, file.name || "cv.pdf", file.type || "", bytes);
  if (!saved.ok) {
    const status = saved.error === "storage" ? 503 : 400;
    return NextResponse.json({ error: saved.error }, { status });
  }

  const updated = await updateCandidateCv(id, saved.cvUrl);
  if (!updated.ok) {
    return NextResponse.json({ error: "missing" }, { status: 404 });
  }

  return NextResponse.json({
    candidate: updated.candidate,
    cvUrl: saved.cvUrl,
    cvScore: content.score,
  });
}
