import { spawn, type ChildProcess } from "node:child_process";
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  normalizeRequiredFields,
  runTurn,
  type Candidate,
  type Cadence,
  type ScreeningFieldId,
  type TurnTrace,
} from "@sazon/screening";
import { createRunId } from "./runs.ts";
import { planInboundCadence, runInboundMessage } from "./inbound-graph.ts";

const port = Number(process.env.PORT ?? 4111);
const apiPort = Number(process.env.LANGGRAPH_API_PORT ?? 2024);
const agentDir = dirname(fileURLToPath(import.meta.url));
const packageRoot = join(agentDir, "..");
const require = createRequire(import.meta.url);
const cliRoot = dirname(require.resolve("@langchain/langgraph-cli/package.json"));

const STUDIO_ORIGINS = new Set([
  "https://smith.langchain.com",
  "https://eu.smith.langchain.com",
]);

function corsHeaders(req: IncomingMessage): Record<string, string> {
  const origin = req.headers.origin;
  const headers: Record<string, string> = {
    "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "access-control-allow-headers":
      req.headers["access-control-request-headers"] || "content-type,authorization,x-api-key",
  };
  if (origin && STUDIO_ORIGINS.has(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-credentials"] = "true";
    headers.vary = "origin";
  } else if (!origin) {
    headers["access-control-allow-origin"] = "*";
  }
  return headers;
}

function json(res: ServerResponse, status: number, body: unknown, req?: IncomingMessage) {
  res.writeHead(status, {
    "content-type": "application/json",
    ...(req ? corsHeaders(req) : {}),
  });
  res.end(JSON.stringify(body));
}

async function readJson<T>(req: IncomingMessage): Promise<T> {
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

function stripCors(headers: IncomingMessage["headers"]): Record<string, string | string[] | undefined> {
  const out: Record<string, string | string[] | undefined> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase().startsWith("access-control-")) continue;
    out[key] = value;
  }
  return out;
}

function proxyToAgentApi(req: IncomingMessage, res: ServerResponse) {
  const headers = { ...req.headers, host: `127.0.0.1:${apiPort}` };
  const upstream = httpRequest(
    {
      hostname: "127.0.0.1",
      port: apiPort,
      path: req.url,
      method: req.method,
      headers,
    },
    (up) => {
      const outHeaders = {
        ...stripCors(up.headers),
        ...corsHeaders(req),
      };
      res.writeHead(up.statusCode ?? 502, outHeaders);
      up.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) json(res, 502, { error: "agent_api_unreachable" }, req);
    else res.end();
  });
  req.pipe(upstream);
}

const nJobsPerWorker = Math.max(
  1,
  Math.min(4, Number(process.env.LANGGRAPH_N_JOBS_PER_WORKER ?? 2) || 2),
);

let apiChild: ChildProcess | null = null;
let apiRestartTimer: ReturnType<typeof setTimeout> | null = null;
let apiRestartAttempts = 0;
let shuttingDown = false;

function startAgentApi(): ChildProcess {
  const bin = join(cliRoot, "dist/cli/cli.mjs");
  const child = spawn(
    process.execPath,
    [
      bin,
      "dev",
      "--host",
      "127.0.0.1",
      "--port",
      String(apiPort),
      "--no-browser",
      "--no-reload",
      "--n-jobs-per-worker",
      String(nJobsPerWorker),
      "--config",
      join(packageRoot, "langgraph.json"),
    ],
    {
      cwd: packageRoot,
      env: {
        ...process.env,
        // Prefer explicit tracing; default on when a LangSmith key is present.
        LANGSMITH_TRACING:
          process.env.LANGSMITH_TRACING
          ?? (process.env.LANGSMITH_API_KEY || process.env.LANGCHAIN_API_KEY ? "true" : "false"),
        LANGSMITH_API_KEY: process.env.LANGSMITH_API_KEY || process.env.LANGCHAIN_API_KEY || "",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  child.stdout?.on("data", (chunk: Buffer) => {
    process.stdout.write(chunk);
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    process.stderr.write(chunk);
  });
  child.on("exit", (code, signal) => {
    console.error(JSON.stringify({
      type: "langgraph.api.exit",
      code,
      signal,
      restarting: !shuttingDown,
    }));
    apiChild = null;
    // Keep /turn (screening fallback) alive — restart Studio API instead of dying.
    if (!shuttingDown) scheduleAgentApiRestart();
  });
  return child;
}

function scheduleAgentApiRestart() {
  if (apiRestartTimer || shuttingDown) return;
  apiRestartAttempts += 1;
  const delayMs = Math.min(30_000, 1_000 * 2 ** Math.min(apiRestartAttempts - 1, 4));
  console.error(JSON.stringify({
    type: "langgraph.api.restart_scheduled",
    attempt: apiRestartAttempts,
    delayMs,
  }));
  apiRestartTimer = setTimeout(() => {
    apiRestartTimer = null;
    try {
      apiChild = startAgentApi();
      void waitForAgentApi(45_000)
        .then(() => {
          apiRestartAttempts = 0;
          console.error(JSON.stringify({ type: "langgraph.api.restart_ok" }));
        })
        .catch((error) => {
          console.error(JSON.stringify({
            type: "langgraph.api.restart_failed",
            error: error instanceof Error ? error.message : String(error),
          }));
          scheduleAgentApiRestart();
        });
    } catch (error) {
      console.error(JSON.stringify({
        type: "langgraph.api.restart_spawn_failed",
        error: error instanceof Error ? error.message : String(error),
      }));
      scheduleAgentApiRestart();
    }
  }, delayMs);
}

async function waitForAgentApi(timeoutMs = 60_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`http://127.0.0.1:${apiPort}/ok`);
      if (response.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`langgraph api did not become ready on :${apiPort}`);
}

apiChild = startAgentApi();

try {
  await waitForAgentApi();
  apiRestartAttempts = 0;
} catch (error) {
  console.error(JSON.stringify({
    type: "langgraph.api.initial_wait_failed",
    error: error instanceof Error ? error.message : String(error),
  }));
  // Still serve /turn with screening fallback while API recovers.
  scheduleAgentApiRestart();
}

process.on("SIGTERM", () => {
  shuttingDown = true;
  apiChild?.kill("SIGTERM");
});
process.on("SIGINT", () => {
  shuttingDown = true;
  apiChild?.kill("SIGINT");
});

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "127.0.0.1"}`);

  if (req.method === "OPTIONS") {
    res.writeHead(204, corsHeaders(req));
    res.end();
    return;
  }

  if (req.method === "GET" && url.pathname === "/health") {
    json(res, 200, { ok: true, engine: "langgraph", api: apiPort }, req);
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
        jobRequiredFields?: ScreeningFieldId[];
        jobTitle?: string;
        jobNotes?: string;
        eventKind?:
          | "turn"
          | "kickoff"
          | "status_change"
          | "job_change"
          | "silence_nudge"
          | "required_ask"
          | "position_filled";
        eventPayload?: string;
      }>(req);

      const runId = createRunId();
      let reply = "";
      let cadence: Cadence = cadenceFromReply("");
      let confirmStage = "none";
      let trace: TurnTrace = {
        steps: ["ingest", "prompt_guard", "gap_fast", "humanize_smart", "finalize"],
        tools: ["freellmapi"],
        revisions: 0,
        intent: "ask",
      };
      let graphError: string | undefined;
      let nextCandidate = body.candidate;

      try {
        const graphState = await runInboundMessage({
          text: body.text,
          channel: body.channel ?? body.candidate.channel,
          candidateId: body.candidate.id,
          runId,
          profile: body.candidate.profile,
          messages: body.candidate.messages,
          requiredFields: body.jobRequiredFields ?? normalizeRequiredFields([]),
          seenRequiredFields: body.candidate.seenRequiredFields,
          cvUrl: body.candidate.cvUrl,
          cadenceSalt: body.candidate.cadenceSalt,
          pendingSensitiveConfirm: body.candidate.pendingSensitiveConfirm ?? null,
          status: body.candidate.status,
          summary: body.candidate.summary,
          jobTitle: body.jobTitle,
          jobNotes: body.jobNotes,
          eventKind: body.eventKind,
          eventPayload: body.eventPayload,
        });
        reply = graphState.reply?.trim() || "";
        graphError = graphState.error;
        confirmStage = graphState.confirmStage ?? "none";
        cadence = graphState.cadence ?? planInboundCadence(reply, body.candidate.cadenceSalt ?? 7);
        nextCandidate = {
          ...body.candidate,
          profile: graphState.profile ?? body.candidate.profile,
          seenRequiredFields: graphState.seenRequiredFieldsNext ?? body.candidate.seenRequiredFields,
          pendingSensitiveConfirm:
            graphState.pendingSensitiveConfirm === null
              ? undefined
              : (graphState.pendingSensitiveConfirm ?? body.candidate.pendingSensitiveConfirm),
        };
        if (graphState.pendingSensitiveConfirm === null) {
          delete nextCandidate.pendingSensitiveConfirm;
        }
        trace = {
          ...trace,
          steps: [
            "ingest",
            "prompt_guard",
            "confirm_extract",
            "gap_fast",
            "req_delta_check",
            String(confirmStage),
            "humanize_smart",
            "ai_scan",
            "finalize",
          ],
          tools: ["freellmapi", graphState.model ?? "smart"],
          revisions: graphState.humanizeRetries ?? 0,
          intent:
            confirmStage === "refuse"
              ? "guard"
              : confirmStage === "extract"
                ? "confirm"
                : "ask",
        };
      } catch (error) {
        graphError = error instanceof Error ? error.message : "graph_failed";
      }

      if (body.skipReply) {
        json(res, 200, {
          candidate: nextCandidate,
          cadence,
          trace,
          runId,
          reply: reply || undefined,
          confirmStage,
          graphError,
        }, req);
        return;
      }

      if (!reply || (graphError && !reply)) {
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
        }, req);
        return;
      }

      const next = appendTurnMessages(nextCandidate, body.text, reply);

      json(res, 200, {
        candidate: next,
        cadence,
        trace,
        runId,
        reply,
        confirmStage,
      }, req);
    } catch {
      json(res, 400, { error: "bad_request" }, req);
    }
    return;
  }

  proxyToAgentApi(req, res);
}).listen(port, "0.0.0.0", () => {
  console.info(JSON.stringify({
    type: "langgraph.listen",
    port,
    apiPort,
    pid: apiChild.pid,
  }));
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    apiChild.kill("SIGTERM");
    process.exit(0);
  });
}
