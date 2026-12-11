import { redirect } from "next/navigation";

function studioTarget() {
  const studio = (process.env.LANGGRAPH_STUDIO_URL || "https://smith.langchain.com/studio").replace(/\/$/, "");
  const base = (
    process.env.LANGGRAPH_PUBLIC_URL
    || process.env.NEXT_PUBLIC_LANGGRAPH_PUBLIC_URL
    || "http://127.0.0.1:4111"
  ).replace(/\/$/, "");
  const url = new URL(studio.includes("?") ? studio : `${studio}/`);
  if (!url.searchParams.has("baseUrl")) {
    url.searchParams.set("baseUrl", base);
  }
  return url.toString();
}

/** Entry to LangGraph Studio (top-level; Smith blocks iframes). */
export default function GraphPage() {
  redirect(studioTarget());
}
