import { writeFileSync } from "node:fs";
import { mastraWorkflowGraph } from "./workflow.ts";

const target = new URL("../../../apps/web/lib/mastra-graph.json", import.meta.url);
writeFileSync(target, `${JSON.stringify(mastraWorkflowGraph(), null, 2)}\n`);
