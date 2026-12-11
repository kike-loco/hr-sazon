import { writeFileSync } from "node:fs";
import { langgraphWorkflowGraph } from "./workflow.ts";

const target = new URL("../../../apps/web/lib/langgraph-graph.json", import.meta.url);
writeFileSync(target, `${JSON.stringify(langgraphWorkflowGraph(), null, 2)}\n`);
