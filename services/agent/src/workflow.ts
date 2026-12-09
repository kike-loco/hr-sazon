import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import { runTurn, type Candidate } from "@sazon/screening";

const payload = z.object({
  candidate: z.custom<Candidate>(),
  text: z.string(),
  now: z.string().optional(),
  origin: z.string().optional(),
  revisions: z.number().default(0),
  clean: z.boolean().default(false),
});

type Payload = z.infer<typeof payload>;

function stage(id: string, description: string) {
  return createStep({
    id,
    description,
    inputSchema: payload,
    outputSchema: payload,
    execute: async ({ inputData }) => inputData,
  });
}

const guardInput = stage("guard-input", "Corta inyección, cambio de rol y temas fuera de la vacante.");
const extract = stage("extract", "Saca JSON del turno. El modelo no decide el descarte.");
const tools = stage("tools", "Zona, FAQ, ficha y huecos.");
const rules = stage("rules", "Siguiente intención, puntaje y columna del kanban.");

const draft = createStep({
  id: "draft",
  description: "Redacta en personaje. Si el guard de salida falla, vuelve a entrar.",
  inputSchema: payload,
  outputSchema: payload,
  execute: async ({ inputData }) => {
    const revisions = (inputData.revisions ?? 0) + 1;
    return { ...inputData, revisions, clean: revisions >= 3 };
  },
});

const cadence = createStep({
  id: "cadence",
  description: "Pausa, escritura, typo raro y un borrador que se revoca.",
  inputSchema: payload,
  outputSchema: payload,
  execute: async ({ inputData }) => {
    const result = runTurn(
      inputData.candidate,
      inputData.text,
      inputData.now ? new Date(inputData.now) : new Date(),
      inputData.origin,
    );
    return {
      ...inputData,
      candidate: result.candidate,
      text: result.cadence.text,
      clean: true,
      revisions: result.trace.revisions,
    };
  },
});

export const screeningTurn = createWorkflow({
  id: "screening-turn",
  inputSchema: payload,
  outputSchema: payload,
})
  .then(guardInput)
  .then(extract)
  .then(tools)
  .then(rules)
  .dowhile(draft, async ({ inputData }) => inputData.clean !== true)
  .then(cadence)
  .commit();

export function mastraWorkflowGraph() {
  return {
    id: screeningTurn.id,
    name: "Screening turn",
    stepGraph: screeningTurn.serializedStepGraph,
  };
}

export type { Payload };
