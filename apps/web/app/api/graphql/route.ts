import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { readSession } from "@/lib/auth";
import { dgraphGraphql } from "@/lib/dgraph-graphql";

export const runtime = "nodejs";

/** Authenticated GraphQL proxy to Dgraph Alpha. Injects ACL; browser never sees secrets. */
export async function POST(request: Request) {
  const jar = await cookies();
  const session = await readSession(jar.get("hr_session")?.value);
  if (!session) return NextResponse.json({ error: "auth" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    query?: string;
    variables?: Record<string, unknown>;
    operationName?: string;
  } | null;
  if (!body?.query || typeof body.query !== "string") {
    return NextResponse.json({ error: "query" }, { status: 400 });
  }

  try {
    const result = await dgraphGraphql(body.query, body.variables);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { errors: [{ message: error instanceof Error ? error.message : String(error) }] },
      { status: 502 },
    );
  }
}
