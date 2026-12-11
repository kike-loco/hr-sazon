import { writeFileSync } from "node:fs";
import { inboundGraphSchema } from "./inbound-graph.ts";
import { langgraphWorkflowGraph } from "./workflow.ts";

const workflowTarget = new URL("../../../apps/web/lib/langgraph-graph.json", import.meta.url);
writeFileSync(workflowTarget, `${JSON.stringify(langgraphWorkflowGraph(), null, 2)}\n`);

const inboundTarget = new URL("../../../apps/web/lib/inbound-graph.json", import.meta.url);
writeFileSync(inboundTarget, `${JSON.stringify(inboundGraphSchema(), null, 2)}\n`);
