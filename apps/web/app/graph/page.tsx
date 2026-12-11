"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Stage } from "@/components/stage";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const Diagram = dynamic(
  () => import("@/components/langgraph-diagram").then((mod) => mod.LangGraphDiagram),
  { ssr: false },
);

type AgentRun = {
  id: string;
  startedAt: string;
  finishedAt?: string;
  input: string;
  route?: "fast" | "smart";
  model?: string;
  nodes: { node: string; at: string; detail?: string }[];
  output?: string;
  error?: string;
};

/** Same frozen LangGraph canvas skeleton as /workflow (start → steps → end). */
const skeletonNodes = [
  { id: "start", kind: "start" },
  { id: "ingest", kind: "step" },
  { id: "route_complexity", kind: "step" },
  { id: "llm_fast", kind: "step" },
  { id: "llm_smart", kind: "step" },
  { id: "finalize", kind: "step" },
  { id: "end", kind: "end" },
] as const;

export default function GraphPage() {
  const t = useTranslations("graph");
  const [phase, setPhase] = useState<"loading" | "error" | "ready">("loading");
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const selected = runs.find((run) => run.id === selectedId) ?? runs[0] ?? null;

  const loadRuns = useCallback(async () => {
    try {
      const response = await fetch("/api/runs?limit=30", { cache: "no-store" });
      if (!response.ok) throw new Error("runs");
      const body = (await response.json()) as { runs?: AgentRun[] };
      setRuns(Array.isArray(body.runs) ? body.runs : []);
    } catch {
      /* keep prior runs */
    }
  }, []);

  useEffect(() => {
    void fetch("/api/graph").then((response) => {
      setPhase(response.ok ? "ready" : "error");
    }).catch(() => setPhase("error"));
    void loadRuns();
    const timer = window.setInterval(() => void loadRuns(), 4000);
    return () => window.clearInterval(timer);
  }, [loadRuns]);

  useEffect(() => {
    if (phase !== "loading") {
      setNote("");
      return;
    }
    const timer = window.setTimeout(() => setNote(t("loading")), 100);
    return () => window.clearTimeout(timer);
  }, [phase, t]);

  return (
    <div className="page-stack" data-page="graph">
      <header className="page-head">
        <h1 data-page-title="graph">{t("title")}</h1>
        <p className="lede">{t("lede")}</p>
        <p className="live" role="status">{note}</p>
      </header>
      <Stage className="workflow-stage">
        {phase === "loading" ? (
          <div className="langgraph-canvas skeleton" aria-busy="true" inert aria-hidden="true">
            <div className="langgraph-skel-track">
              {skeletonNodes.map((node) => (
                <article key={node.id} className={`langgraph-node kind-${node.kind}`} data-node={node.id}>
                  <span>{node.kind}</span>
                  <strong>
                    {node.id === "start" ? t("start") : node.id === "end" ? t("end") : node.id}
                  </strong>
                  <p>{t("step")}</p>
                </article>
              ))}
            </div>
          </div>
        ) : null}
        {phase === "error" ? <p role="alert">{t("loadError")}</p> : null}
        {phase === "ready" ? (
          <Diagram graph="inbound" diagramLabel={t("diagramLabel")} />
        ) : null}
      </Stage>

      <section className="graph-runs" aria-label={t("runsLabel")} data-panel="graph-runs">
        <div className="graph-runs-head">
          <h2>{t("runsTitle")}</h2>
          <Button type="button" variant="outline" size="sm" data-action="refresh-runs" onClick={() => void loadRuns()}>
            {t("refresh")}
          </Button>
        </div>
        {runs.length === 0 ? (
          <p className="graph-runs-empty">{t("runsEmpty")}</p>
        ) : (
          <ul className="graph-runs-list">
            {runs.map((run) => {
              const active = (selected?.id ?? null) === run.id;
              return (
                <li key={run.id}>
                  <button
                    type="button"
                    className={cn("graph-run-item", active && "is-selected")}
                    data-run-id={run.id}
                    data-run-route={run.route ?? ""}
                    onClick={() => setSelectedId(run.id)}
                  >
                    <span className="graph-run-meta">
                      <strong>{run.route ?? "—"}</strong>
                      <span>{run.model ?? t("modelUnknown")}</span>
                    </span>
                    <span className="graph-run-input">{run.input}</span>
                    <span className="graph-run-nodes">
                      {run.nodes.map((node) => node.node).join(" → ")}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {selected ? (
          <div className="graph-run-detail" data-run-detail={selected.id}>
            <p><span>{t("detailInput")}</span> {selected.input}</p>
            <p><span>{t("detailOutput")}</span> {selected.output || selected.error || "—"}</p>
            <p><span>{t("detailPath")}</span> {selected.nodes.map((node) => node.node).join(" → ")}</p>
          </div>
        ) : null}
      </section>
    </div>
  );
}
