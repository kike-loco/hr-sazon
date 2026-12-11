export type RunNodeLog = {
  node: string;
  at: string;
  detail?: string;
};

export type AgentRun = {
  id: string;
  startedAt: string;
  finishedAt?: string;
  input: string;
  channel?: string;
  candidateId?: string;
  route?: "fast" | "smart";
  model?: string;
  nodes: RunNodeLog[];
  output?: string;
  thinking?: string;
  error?: string;
};

const MAX_RUNS = 100;
const runs = new Map<string, AgentRun>();
const order: string[] = [];

export function createRunId(): string {
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function startRun(partial: Pick<AgentRun, "id" | "input" | "channel" | "candidateId">): AgentRun {
  const run: AgentRun = {
    ...partial,
    startedAt: new Date().toISOString(),
    nodes: [],
  };
  runs.set(run.id, run);
  order.unshift(run.id);
  while (order.length > MAX_RUNS) {
    const drop = order.pop();
    if (drop) runs.delete(drop);
  }
  return run;
}

export function appendNode(runId: string, node: string, detail?: string): void {
  const run = runs.get(runId);
  if (!run) return;
  const entry: RunNodeLog = { node, at: new Date().toISOString(), detail };
  run.nodes.push(entry);
  console.info(JSON.stringify({ type: "langgraph.node", runId, ...entry }));
}

export function finishRun(
  runId: string,
  patch: Partial<Pick<AgentRun, "route" | "model" | "output" | "thinking" | "error">>,
): AgentRun | undefined {
  const run = runs.get(runId);
  if (!run) return undefined;
  Object.assign(run, patch, { finishedAt: new Date().toISOString() });
  console.info(JSON.stringify({
    type: "langgraph.run",
    runId,
    route: run.route,
    model: run.model,
    error: run.error,
    input: run.input.slice(0, 120),
  }));
  return run;
}

export function listRuns(limit = 40): AgentRun[] {
  return order.slice(0, limit).map((id) => runs.get(id)!).filter(Boolean);
}

export function getRun(id: string): AgentRun | undefined {
  return runs.get(id);
}
