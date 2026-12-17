import { cookies } from "next/headers";
import { readSession } from "@/lib/auth";
import { dgraphConfigured, dgraphFetch } from "@/lib/dgraph";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * NDJSON subscription stream. The client atom chooses the GraphQL subscription
 * document + variables; this route holds the Dgraph WS (or polls queryJob) and
 * forwards payloads. ACL stays on the server.
 */
export async function POST(request: Request) {
  const jar = await cookies();
  const session = await readSession(jar.get("hr_session")?.value);
  if (!session) {
    return new Response(JSON.stringify({ error: "auth" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }
  if (!dgraphConfigured()) {
    return new Response(JSON.stringify({ error: "dgraph" }), {
      status: 503,
      headers: { "content-type": "application/json" },
    });
  }

  const body = (await request.json().catch(() => null)) as {
    query?: string;
    variables?: Record<string, unknown>;
    /** When true, treat query as a normal query and poll. */
    pollMs?: number;
  } | null;
  if (!body?.query) {
    return new Response(JSON.stringify({ error: "query" }), {
      status: 400,
      headers: { "content-type": "application/json" },
    });
  }

  const pollMs = Math.min(Math.max(body.pollMs ?? 2000, 800), 10_000);
  const encoder = new TextEncoder();
  let closed = false;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      };
      send({ type: "ready" });

      while (!closed) {
        try {
          const response = await dgraphFetch("/graphql", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ query: body.query, variables: body.variables }),
          });
          const json = await response.json();
          send({ type: "next", payload: json });
        } catch (error) {
          send({
            type: "error",
            message: error instanceof Error ? error.message : String(error),
          });
        }
        await new Promise((resolve) => setTimeout(resolve, pollMs));
      }
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
