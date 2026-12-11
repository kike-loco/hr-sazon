import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { runTurn, type Cadence, type Candidate, type TurnTrace } from "@sazon/screening";
import { inboundGraphSchema } from "./inbound-graph.ts";

const TurnAnnotation = Annotation.Root({
  candidate: Annotation<Candidate>,
  text: Annotation<string>,
  now: Annotation<string | undefined>,
  origin: Annotation<string | undefined>,
  revisions: Annotation<number>,
  clean: Annotation<boolean>,
  cadenceOut: Annotation<Cadence | undefined>,
  traceOut: Annotation<TurnTrace | undefined>,
});

async function passthrough(state: typeof TurnAnnotation.State) {
  return state;
}

async function draftNode(state: typeof TurnAnnotation.State) {
  const revisions = (state.revisions ?? 0) + 1;
  return { revisions, clean: revisions >= 3 };
}

async function cadenceNode(state: typeof TurnAnnotation.State) {
  const result = runTurn(
    state.candidate,
    state.text,
    state.now ? new Date(state.now) : new Date(),
    state.origin,
  );
  return {
    candidate: result.candidate,
    text: result.cadence.text,
    clean: true,
    revisions: result.trace.revisions,
    cadenceOut: result.cadence,
    traceOut: result.trace,
  };
}

/** Legacy screening diagram graph (still used by /workflow UI). */
const screeningGraph = new StateGraph(TurnAnnotation)
  .addNode("guard_input", passthrough)
  .addNode("extract", passthrough)
  .addNode("tools", passthrough)
  .addNode("rules", passthrough)
  .addNode("draft", draftNode)
  .addNode("cadence", cadenceNode)
  .addEdge(START, "guard_input")
  .addEdge("guard_input", "extract")
  .addEdge("extract", "tools")
  .addEdge("tools", "rules")
  .addEdge("rules", "draft")
  .addConditionalEdges("draft", (state) => (state.clean ? "cadence" : "draft"), {
    draft: "draft",
    cadence: "cadence",
  })
  .addEdge("cadence", END);

export const screeningTurn = screeningGraph.compile({ name: "screening-turn" });

/** Frozen step graph for `/workflow` diagram (legacy screening). */
export function langgraphWorkflowGraph() {
  return {
    id: "screening-turn",
    name: "Screening turn",
    stepGraph: [
      {
        type: "step",
        step: {
          id: "guard-input",
          description: "Corta inyección, cambio de rol y temas fuera de la vacante.",
          canSuspend: false,
        },
      },
      {
        type: "step",
        step: {
          id: "extract",
          description: "Saca JSON del turno. El modelo no decide el descarte.",
          canSuspend: false,
        },
      },
      {
        type: "step",
        step: {
          id: "tools",
          description: "Zona, FAQ, ficha y huecos.",
          canSuspend: false,
        },
      },
      {
        type: "step",
        step: {
          id: "rules",
          description: "Siguiente intención, puntaje y columna del kanban.",
          canSuspend: false,
        },
      },
      {
        type: "loop",
        step: {
          type: "step",
          step: {
            id: "draft",
            description: "Redacta en personaje. Si el guard de salida falla, vuelve a entrar.",
            canSuspend: false,
          },
        },
        loopType: "dowhile",
      },
      {
        type: "step",
        step: {
          id: "cadence",
          description: "Pausa, escritura, typo raro y un borrador que se revoca.",
          canSuspend: false,
        },
      },
    ],
  };
}

/** Inbound FreeLLMAPI graph schema for `/graph`. */
export function langgraphInboundGraph() {
  return inboundGraphSchema();
}

export async function runScreeningTurn(input: {
  candidate: Candidate;
  text: string;
  now?: string;
  origin?: string;
}) {
  return screeningTurn.invoke({
    candidate: input.candidate,
    text: input.text,
    now: input.now,
    origin: input.origin,
    revisions: 0,
    clean: false,
  });
}
