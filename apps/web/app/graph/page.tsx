import { GraphGate } from "@/components/graph-gate";

function studioTarget() {
  // Always HTTPS — http://smith.langchain.com redirects oddly (:443) and breaks deep links.
  const rawStudio = (process.env.LANGGRAPH_STUDIO_URL || "https://smith.langchain.com/studio").trim();
  const studio = rawStudio.replace(/^http:\/\//i, "https://").replace(/\/$/, "");
  const base = (
    process.env.LANGGRAPH_PUBLIC_URL
    || process.env.NEXT_PUBLIC_LANGGRAPH_PUBLIC_URL
    || "http://127.0.0.1:4111"
  ).replace(/\/$/, "");
  // Canonical entry is /studio/?baseUrl=… — not /studio/thread (that path needs a live connection first).
  const root = studio.includes("/studio") ? studio.replace(/\/studio.*/, "/studio") : `${studio}/studio`;
  const url = new URL(`${root}/`);
  url.protocol = "https:";
  url.searchParams.set("baseUrl", base);
  return url.toString();
}

/** Entry to LangGraph Studio (top-level; Smith blocks iframes). */
export default function GraphPage() {
  return <GraphGate studioUrl={studioTarget()} />;
}
