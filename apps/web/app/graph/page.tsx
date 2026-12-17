import { headers } from "next/headers";
import { GraphGate } from "@/components/graph-gate";
import { graphStudioUrl, isLocalGraphHost } from "@/lib/graph-access";

/** Production opens LangGraph Studio. Localhost stays on a disabled Graph page. */
export default async function GraphPage() {
  const host = (await headers()).get("host") ?? "";
  if (isLocalGraphHost(host)) {
    return <GraphGate studioUrl={null} />;
  }
  return <GraphGate studioUrl={graphStudioUrl(host)} />;
}
