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
import workflowGraph from "@/lib/langgraph-graph.json";
import inboundGraph from "@/lib/inbound-graph.json";

type StepEntry = {
  type: "step";
  step: { id: string; description?: string };
};

type LoopEntry = {
  type: "loop";
  loopType: string;
  step: StepEntry;
};

type Entry = StepEntry | LoopEntry;

type GraphDoc = {
  id?: string;
  name?: string;
  stepGraph: Entry[];
};

const width = 240;
const height = 88;

const GRAPHS: Record<"workflow" | "inbound", GraphDoc> = {
  workflow: workflowGraph as GraphDoc,
  inbound: inboundGraph as GraphDoc,
};

function labelOf(entry: Entry): { id: string; detail: string; kind: string } {
  if (entry.type === "loop") {
    return {
      id: entry.step.step.id,
      detail: entry.step.step.description ?? "",
      kind: entry.loopType,
    };
  }
  return { id: entry.step.id, detail: entry.step.description ?? "", kind: "step" };
}

function layout(entries: Entry[]): { nodes: Node[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: 36, ranksep: 64 });

  const nodes: Node[] = [];
  const edges: Edge[] = [];
  const push = (id: string, kind: string, detail: string) => {
    g.setNode(id, { width, height });
    nodes.push({
      id,
      position: { x: 0, y: 0 },
      data: { kind, detail },
      type: "stage",
      draggable: false,
      connectable: false,
    });
  };

  push("__start", "start", "");
  let previous = "__start";
  for (const entry of entries) {
    const stage = labelOf(entry);
    push(stage.id, stage.kind, stage.detail);
    edges.push({ id: `${previous}-${stage.id}`, source: previous, target: stage.id });
    g.setEdge(previous, stage.id);
    if (entry.type === "loop") {
      edges.push({
        id: `${stage.id}-again`,
        source: stage.id,
        target: stage.id,
        label: entry.loopType,
        type: "smoothstep",
      });
    }
    previous = stage.id;
  }
  push("__end", "end", "");
  edges.push({ id: `${previous}-__end`, source: previous, target: "__end" });
  g.setEdge(previous, "__end");

  dagre.layout(g);
  for (const node of nodes) {
    const placed = g.node(node.id);
    node.position = { x: placed.x - width / 2, y: placed.y - height / 2 };
  }
  return { nodes, edges };
}

function StageNode({ id, data }: NodeProps) {
  const t = useTranslations("workflow");
  const kind = String(data.kind ?? "");
  const detail = String(data.detail ?? "");
  const title = id === "__start" ? t("start") : id === "__end" ? t("end") : id;
  return (
    <article className={`langgraph-node kind-${kind}`} data-node={id}>
      <span>{kind}</span>
      <strong>{title}</strong>
      {detail ? <p>{detail}</p> : null}
    </article>
  );
}

const nodeTypes = { stage: StageNode };

/** Frozen LangGraph step-graph canvas (same UI as /workflow). */
export function LangGraphDiagram({
  graph = "workflow",
  diagramLabel,
}: {
  graph?: "workflow" | "inbound";
  diagramLabel?: string;
}) {
  const t = useTranslations("workflow");
  const doc = GRAPHS[graph];
  const mapped = useMemo(() => layout(doc.stepGraph as Entry[]), [doc]);
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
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
  }, [graph]);

  return (
    <div
      className="langgraph-canvas"
      aria-label={diagramLabel ?? t("diagramLabel")}
      data-graph={graph}
    >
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
