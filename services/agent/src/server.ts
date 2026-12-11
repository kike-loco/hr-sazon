import { createServer } from "node:http";
import { runTurn, type Candidate, type Cadence, type TurnTrace } from "@sazon/screening";
import { createRunId, getRun, listRuns } from "./runs.ts";
import { inboundGraphSchema, runInboundMessage } from "./inbound-graph.ts";
import { langgraphWorkflowGraph } from "./workflow.ts";

const port = Number(process.env.PORT ?? 4111);

function json(res: import("node:http").ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function readJson<T>(req: import("node:http").IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as T;
}

function appendTurnMessages(candidate: Candidate, text: string, reply: string): Candidate {
  const at = new Date().toISOString();
  const messages = [...candidate.messages];
  const last = messages[messages.length - 1];
  const alreadyUser =
    last?.role === "user"
    && last.body.trim() === text.trim();
  if (!alreadyUser && text.trim()) {
    messages.push({ role: "user", body: text, at });
  }
  if (reply.trim()) {
    messages.push({ role: "assistant", body: reply, at: new Date().toISOString() });
  }
  return {
    ...candidate,
    messages,
    updatedAt: new Date().toISOString(),
  };
}

function cadenceFromReply(text: string): Cadence {
  return {
    thinkMs: 0,
    typeMs: Math.min(1800, Math.max(400, text.length * 24)),
    typo: false,
    revoke: false,
    text,
  };
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "127.0.0.1"}`);

  if (req.method === "GET" && url.pathname === "/health") {
    json(res, 200, { ok: true, engine: "langgraph" });
    return;
  }

  if (req.method === "GET" && url.pathname === "/workflow") {
    json(res, 200, langgraphWorkflowGraph());
    return;
  }

  if (req.method === "GET" && url.pathname === "/graph") {
    json(res, 200, inboundGraphSchema());
    return;
  }

  if (req.method === "GET" && url.pathname === "/runs") {
    const limit = Number(url.searchParams.get("limit") ?? 40);
    json(res, 200, { runs: listRuns(Number.isFinite(limit) ? limit : 40) });
    return;
  }

  if (req.method === "GET" && url.pathname.startsWith("/runs/")) {
    const id = decodeURIComponent(url.pathname.slice("/runs/".length));
    const run = getRun(id);
    if (!run) {
      json(res, 404, { error: "missing" });
      return;
    }
    json(res, 200, { run });
    return;
  }

  if (req.method === "POST" && url.pathname === "/turn") {
    try {
      const body = await readJson<{
        candidate: Candidate;
        text: string;
        now?: string;
        origin?: string;
        channel?: string;
        skipReply?: boolean;
      }>(req);

      const runId = createRunId();
      let reply = "";
      let trace: TurnTrace = {
        steps: ["ingest", "route_complexity", "llm", "finalize"],
        tools: ["freellmapi"],
        revisions: 0,
        intent: "ask",
      };
      let graphError: string | undefined;

      try {
        const graphState = await runInboundMessage({
          text: body.text,
          channel: body.channel ?? body.candidate.channel,
          candidateId: body.candidate.id,
          runId,
        });
        reply = graphState.reply?.trim() || "";
        graphError = graphState.error;
        if (graphState.route) {
          trace = {
            ...trace,
            steps: [
              "ingest",
              "route_complexity",
              graphState.route === "smart" ? "llm_smart" : "llm_fast",
              "finalize",
            ],
            tools: ["freellmapi", graphState.model ?? graphState.route],
          };
        }
      } catch (error) {
        graphError = error instanceof Error ? error.message : "graph_failed";
      }

      if (body.skipReply) {
        json(res, 200, {
          candidate: body.candidate,
          cadence: cadenceFromReply(reply || ""),
          trace,
          runId,
          reply: reply || undefined,
          graphError,
        });
        return;
      }

      if (!reply || graphError) {
        const fallback = runTurn(
          body.candidate,
          body.text,
          body.now ? new Date(body.now) : new Date(),
          body.origin,
        );
        json(res, 200, {
          candidate: fallback.candidate,
          cadence: fallback.cadence,
          trace: {
            ...fallback.trace,
            tools: [...fallback.trace.tools, "fallback_screening", runId],
          },
          runId,
          graphError,
        });
        return;
      }

      const next = appendTurnMessages(body.candidate, body.text, reply);

      json(res, 200, {
        candidate: next,
        cadence: cadenceFromReply(reply),
        trace,
        runId,
        reply,
      });
    } catch {
      json(res, 400, { error: "bad_request" });
    }
    return;
  }

  res.writeHead(404);
  res.end();
}).listen(port, "0.0.0.0", () => {
  console.info(JSON.stringify({ type: "langgraph.listen", port }));
});
