import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import {
  createFastLlm,
  createSmartLlm,
  fastModelId,
  llmConfigured,
  smartModelId,
} from "./llm.ts";
import { appendNode, finishRun, startRun } from "./runs.ts";

export type ComplexityRoute = "fast" | "smart";

const InboundAnnotation = Annotation.Root({
  input: Annotation<string>,
  channel: Annotation<string | undefined>,
  candidateId: Annotation<string | undefined>,
  runId: Annotation<string>,
  route: Annotation<ComplexityRoute | undefined>,
  model: Annotation<string | undefined>,
  reply: Annotation<string | undefined>,
  thinking: Annotation<string | undefined>,
  error: Annotation<string | undefined>,
});

const COMPLEX_HINT =
  /\b(negoci\w*|salari\w*|oferta|contrato|legal|explic\w*|por\s+qu[eé]|compar\w*|estrateg\w*|plan\w*|analy[sz]\w*|explain|why|complex|thinking)\b/i;

export function chooseRoute(text: string): ComplexityRoute {
  const trimmed = text.trim();
  if (trimmed.length > 280) return "smart";
  if (COMPLEX_HINT.test(trimmed)) return "smart";
  if ((trimmed.match(/[?.!]/g) || []).length >= 3) return "smart";
  return "fast";
}

function contentText(content: unknown): string {
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part) {
          return String((part as { text?: string }).text ?? "");
        }
        return "";
      })
      .join("")
      .trim();
  }
  return String(content ?? "").trim();
}

async function ingestNode(state: typeof InboundAnnotation.State) {
  appendNode(state.runId, "ingest", `chars=${state.input.length}`);
  return {
    input: state.input.trim(),
  };
}

async function routeNode(state: typeof InboundAnnotation.State) {
  const route = chooseRoute(state.input);
  const model = route === "fast" ? fastModelId() : smartModelId();
  appendNode(state.runId, "route_complexity", `${route} → ${model}`);
  return { route, model };
}

async function llmFastNode(state: typeof InboundAnnotation.State) {
  appendNode(state.runId, "llm_fast", state.model);
  if (!llmConfigured()) {
    return { error: "missing_freellmapi_key", reply: undefined };
  }
  try {
    const llm = createFastLlm();
    const result = await llm.invoke([
      new SystemMessage(
        "You are Nuria, a concise recruiting assistant for Grupo Sazón. Reply briefly in the user's language. One or two short sentences.",
      ),
      new HumanMessage(state.input),
    ]);
    return { reply: contentText(result.content) || "recibido" };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "llm_fast_failed" };
  }
}

async function llmSmartNode(state: typeof InboundAnnotation.State) {
  appendNode(state.runId, "llm_smart", state.model);
  if (!llmConfigured()) {
    return { error: "missing_freellmapi_key", reply: undefined };
  }
  try {
    const llm = createSmartLlm();
    const result = await llm.invoke([
      new SystemMessage(
        "You are Nuria, a careful recruiting assistant for Grupo Sazón. Think through the ask, then answer clearly in the user's language. Keep the spoken reply under 4 short sentences.",
      ),
      new HumanMessage(state.input),
    ]);
    const reply = contentText(result.content) || "recibido";
    const thinking =
      typeof (result as { additional_kwargs?: { reasoning?: string } }).additional_kwargs?.reasoning === "string"
        ? (result as { additional_kwargs: { reasoning: string } }).additional_kwargs.reasoning
        : undefined;
    return { reply, thinking };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "llm_smart_failed" };
  }
}

async function finalizeNode(state: typeof InboundAnnotation.State) {
  appendNode(state.runId, "finalize", state.error ? `error:${state.error}` : "ok");
  finishRun(state.runId, {
    route: state.route,
    model: state.model,
    output: state.reply,
    thinking: state.thinking,
    error: state.error,
  });
  return {};
}

const graph = new StateGraph(InboundAnnotation)
  .addNode("ingest", ingestNode)
  .addNode("route_complexity", routeNode)
  .addNode("llm_fast", llmFastNode)
  .addNode("llm_smart", llmSmartNode)
  .addNode("finalize", finalizeNode)
  .addEdge(START, "ingest")
  .addEdge("ingest", "route_complexity")
  .addConditionalEdges(
    "route_complexity",
    (state) => (state.route === "smart" ? "llm_smart" : "llm_fast"),
    {
      llm_fast: "llm_fast",
      llm_smart: "llm_smart",
    },
  )
  .addEdge("llm_fast", "finalize")
  .addEdge("llm_smart", "finalize")
  .addEdge("finalize", END);

export const inboundMessageGraph = graph.compile({ name: "inbound-message" });

export async function runInboundMessage(input: {
  text: string;
  channel?: string;
  candidateId?: string;
  runId: string;
}) {
  startRun({
    id: input.runId,
    input: input.text,
    channel: input.channel,
    candidateId: input.candidateId,
  });
  return inboundMessageGraph.invoke({
    input: input.text,
    channel: input.channel,
    candidateId: input.candidateId,
    runId: input.runId,
  });
}

/** Schema for dashboard canvas (inbound graph nodes). */
export function inboundGraphSchema() {
  return {
    id: "inbound-message",
    name: "Inbound message",
    stepGraph: [
      {
        type: "step",
        step: {
          id: "ingest",
          description: "Normaliza el mensaje entrante como input del grafo.",
          canSuspend: false,
        },
      },
      {
        type: "step",
        step: {
          id: "route_complexity",
          description: "Elige fast (auto:fast) o smart (auto:max) según complejidad.",
          canSuspend: false,
        },
      },
      {
        type: "step",
        step: {
          id: "llm_fast",
          description: "Respuesta rápida vía FreeLLMAPI auto:fast.",
          canSuspend: false,
        },
      },
      {
        type: "step",
        step: {
          id: "llm_smart",
          description: "Respuesta con thinking vía FreeLLMAPI auto:max.",
          canSuspend: false,
        },
      },
      {
        type: "step",
        step: {
          id: "finalize",
          description: "Persiste el run y deja logs inspectables.",
          canSuspend: false,
        },
      },
    ],
  };
}
