import { writeFileSync } from "node:fs";
import { inboundGraphSchema } from "./inbound-graph.ts";

const inboundTarget = new URL("../../../apps/web/lib/inbound-graph.json", import.meta.url);
writeFileSync(inboundTarget, `${JSON.stringify(inboundGraphSchema(), null, 2)}\n`);
