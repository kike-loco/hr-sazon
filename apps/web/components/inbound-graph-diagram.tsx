"use client";

import { useEffect, useMemo, useState } from "react";
import { animate, stagger } from "animejs";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { motionMs, reducedMotion } from "@/lib/motion";
import {
  Background,
  Controls,
  ReactFlow,
  type ColorMode,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import dagre from "@dagrejs/dagre";
import "@xyflow/react/dist/style.css";
import fallbackGraph from "@/lib/inbound-graph.json";
import { cn } from "@/lib/utils";

type StepEntry = {
  type: "step";
  step: { id: string; description?: string };
};

const width = 220;
const height = 92;

const BRANCH_AFTER = "route_complexity";
const FAST_ID = "llm_fast";
const SMART_ID = "llm_smart";
const FINALIZE_ID = "finalize";

function layout(
  entries: StepEntry[],
  activeNodes: ReadonlySet<string>,
): { nodes: Node[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: 48, ranksep: 72 });

  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const push = (id: string, kind: string, detail: string) => {
    g.setNode(id, { width, height });
    nodes.push({
      id,
      position: { x: 0, y: 0 },
      data: { kind, detail, active: activeNodes.has(id) },
      type: "stage",
      draggable: false,
      connectable: false,
    });
  };

  push("__start", "start", "");
  let previous = "__start";
  for (const entry of entries) {
    const id = entry.step.id;
    if (id === FAST_ID || id === SMART_ID || id === FINALIZE_ID) continue;
    push(id, "step", entry.step.description ?? "");
    edges.push({ id: `${previous}-${id}`, source: previous, target: id });
    g.setEdge(previous, id);
    previous = id;
  }

  // After route_complexity, branch to both LLM nodes then converge on finalize.
  push(FAST_ID, "fast", entries.find((e) => e.step.id === FAST_ID)?.step.description ?? "");
  push(SMART_ID, "smart", entries.find((e) => e.step.id === SMART_ID)?.step.description ?? "");
  push(FINALIZE_ID, "step", entries.find((e) => e.step.id === FINALIZE_ID)?.step.description ?? "");
  push("__end", "end", "");

  const routeId = previous === BRANCH_AFTER || previous ? previous : BRANCH_AFTER;
  edges.push({ id: `${routeId}-${FAST_ID}`, source: routeId, target: FAST_ID, label: "fast" });
  edges.push({ id: `${routeId}-${SMART_ID}`, source: routeId, target: SMART_ID, label: "smart" });
  edges.push({ id: `${FAST_ID}-${FINALIZE_ID}`, source: FAST_ID, target: FINALIZE_ID });
  edges.push({ id: `${SMART_ID}-${FINALIZE_ID}`, source: SMART_ID, target: FINALIZE_ID });
  edges.push({ id: `${FINALIZE_ID}-__end`, source: FINALIZE_ID, target: "__end" });
  g.setEdge(routeId, FAST_ID);
  g.setEdge(routeId, SMART_ID);
  g.setEdge(FAST_ID, FINALIZE_ID);
  g.setEdge(SMART_ID, FINALIZE_ID);
  g.setEdge(FINALIZE_ID, "__end");

  dagre.layout(g);
  for (const node of nodes) {
    const placed = g.node(node.id);
    node.position = { x: placed.x - width / 2, y: placed.y - height / 2 };
  }
  return { nodes, edges };
}

function StageNode({ id, data }: NodeProps) {
  const t = useTranslations("graph");
  const kind = String(data.kind ?? "");
  const detail = String(data.detail ?? "");
  const active = Boolean(data.active);
  const title = id === "__start" ? t("start") : id === "__end" ? t("end") : id;
  return (
    <article
      className={cn("langgraph-node", `kind-${kind}`, active && "is-active")}
      data-node={id}
      data-active={active ? "true" : "false"}
    >
      <span>{kind}</span>
      <strong>{title}</strong>
      {detail ? <p>{detail}</p> : null}
    </article>
  );
}

const nodeTypes = { stage: StageNode };

export function InboundGraphDiagram({
  activeNodes = [],
}: {
  activeNodes?: string[];
}) {
  const t = useTranslations("graph");
  const activeSet = useMemo(() => new Set(activeNodes), [activeNodes]);
  const [schema, setSchema] = useState(fallbackGraph);
  const mapped = useMemo(
    () => layout(schema.stepGraph as StepEntry[], activeSet),
    [schema, activeSet],
  );
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    void fetch("/api/graph")
      .then(async (response) => {
        if (!response.ok) return;
        setSchema(await response.json());
      })
      .catch(() => {
        /* keep fallback */
      });
  }, []);

  const colorMode: ColorMode =
    mounted && resolvedTheme === "dark" ? "dark" : "light";

  useEffect(() => {
    if (reducedMotion()) return;
    animate(".langgraph-node", {
      opacity: [0, 1],
      y: [12, 0],
      duration: motionMs,
      delay: stagger(40),
      ease: "out(3)",
    });
  }, [mapped.nodes.length]);

  return (
    <div className="langgraph-canvas inbound-graph-canvas" aria-label={t("diagramLabel")} data-graph="inbound">
      <ReactFlow
        nodes={mapped.nodes}
        edges={mapped.edges}
        nodeTypes={nodeTypes}
        fitView
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        panOnScroll
        colorMode={colorMode}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={20} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
