import { headers } from "next/headers";
import { GraphGate } from "@/components/graph-gate";
import { graphStudioUrl, isLocalGraphHost } from "@/lib/graph-access";

/** Direct /graph visits stay here. The recruiter Graph control opens Studio in a new tab. */
export default async function GraphPage() {
  const host = (await headers()).get("host") ?? "";
  if (isLocalGraphHost(host)) {
    return <GraphGate studioUrl={null} />;
  }
  return <GraphGate studioUrl={graphStudioUrl(host)} />;
}
