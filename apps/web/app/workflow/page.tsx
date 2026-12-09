"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Stage } from "@/components/stage";

const Diagram = dynamic(
  () => import("@/components/mastra-diagram").then((mod) => mod.MastraDiagram),
  { ssr: false },
);

/** Mirrors mastra-diagram layout: start → steps → end (dagre LR, 240×88, ranksep 64). */
const skeletonNodes = [
  { id: "start", kind: "start" },
  { id: "guard-input", kind: "step" },
  { id: "extract", kind: "step" },
  { id: "tools", kind: "step" },
  { id: "rules", kind: "step" },
  { id: "draft", kind: "dowhile" },
  { id: "cadence", kind: "step" },
  { id: "end", kind: "end" },
] as const;

export default function WorkflowPage() {
  const t = useTranslations("workflow");
  const [phase, setPhase] = useState<"loading" | "error" | "ready">("loading");
  const [note, setNote] = useState("");

  useEffect(() => {
    void fetch("/api/workflow").then((response) => {
      setPhase(response.ok ? "ready" : "error");
    }).catch(() => setPhase("error"));
  }, []);

  useEffect(() => {
    if (phase !== "loading") {
      setNote("");
      return;
    }
    const timer = window.setTimeout(() => setNote(t("loading")), 100);
    return () => window.clearTimeout(timer);
  }, [phase, t]);

  return (
    <div className="page-stack" data-page="workflow">
      <header className="page-head">
        <h1 data-page-title="workflow">{t("title")}</h1>
        <p className="lede">{t("lede")}</p>
        <p className="live" role="status">{note}</p>
      </header>
      <Stage className="workflow-stage">
        {phase === "loading" ? (
          <div className="mastra-canvas skeleton" aria-busy="true" inert aria-hidden="true">
            <div className="mastra-skel-track">
              {skeletonNodes.map((node) => (
                <article key={node.id} className={`mastra-node kind-${node.kind}`}>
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
        {phase === "ready" ? <Diagram /> : null}
      </Stage>
    </div>
  );
}
