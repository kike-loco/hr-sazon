function hostnameOf(host: string): string {
  const value = host.trim().toLowerCase();
  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    return (end >= 0 ? value.slice(1, end) : value).split("%")[0] ?? "";
  }
  if (value.split(":").length > 2) return value.split("%")[0] ?? "";
  return (value.split(":")[0] ?? "").split("%")[0] ?? "";
}

/** Local hosts cannot open Graph Studio; production keeps the Studio entry. */
export function isLocalGraphHost(host: string): boolean {
  const hostname = hostnameOf(host);
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "0.0.0.0";
}

function isLocalPublicUrl(value: string): boolean {
  try {
    return isLocalGraphHost(new URL(value).hostname);
  } catch {
    return isLocalGraphHost(value);
  }
}

/** Studio deep link for production. Local Graph never points LangSmith at a loopback agent. */
export function graphStudioUrl(host: string): string | null {
  if (isLocalGraphHost(host)) return null;
  const rawStudio = (process.env.LANGGRAPH_STUDIO_URL || "https://smith.langchain.com/studio").trim();
  const studio = rawStudio.replace(/^http:\/\//i, "https://").replace(/\/$/, "");
  const base = (process.env.LANGGRAPH_PUBLIC_URL || process.env.NEXT_PUBLIC_LANGGRAPH_PUBLIC_URL || "").replace(/\/$/, "");
  if (!base || isLocalPublicUrl(base)) return null;
  const root = studio.includes("/studio") ? studio.replace(/\/studio.*/, "/studio") : `${studio}/studio`;
  const url = new URL(`${root}/`);
  url.protocol = "https:";
  url.searchParams.set("baseUrl", base);
  return url.toString();
}
