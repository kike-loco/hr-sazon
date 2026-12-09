"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { enter, motionMs, reducedMotion } from "@/lib/motion";

export function Stage({
  show = true,
  children,
  className,
}: {
  show?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  // Unmount on the same render as show=false so a leaving stage never shares a
  // frame with the next one (stacked skeleton + content / phantom soft-nav gap).
  const [node, setNode] = useState<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!node || !show) return;
    void enter(node);
  }, [node, show]);

  if (!show) return null;
  return (
    <div ref={setNode} className={className}>
      {children}
    </div>
  );
}

export function useStaged<T>(items: T[], idOf: (item: T) => string) {
  const [rows, setRows] = useState<{ id: string; item: T; show: boolean }[]>([]);
  const idOfRef = useRef(idOf);
  const itemsRef = useRef(items);
  idOfRef.current = idOf;
  itemsRef.current = items;
  const signature = items.map((item) => `${idOf(item)}\u0001${JSON.stringify(item)}`).join("\0");

  useEffect(() => {
    const list = itemsRef.current;
    const identify = idOfRef.current;
    setRows((current) => {
      const incoming = new Map(list.map((item) => [identify(item), item]));
      const next = current.map((row) => (
        incoming.has(row.id)
          ? { id: row.id, item: incoming.get(row.id) as T, show: true }
          : { ...row, show: false }
      ));
      for (const [id, item] of incoming) {
        if (!next.some((row) => row.id === id)) next.push({ id, item, show: true });
      }
      return next;
    });
  }, [signature]);

  useEffect(() => {
    if (!rows.some((row) => !row.show)) return;
    const timer = window.setTimeout(() => {
      setRows((current) => current.filter((row) => row.show));
    }, reducedMotion() ? 0 : motionMs);
    return () => window.clearTimeout(timer);
  }, [rows]);

  return rows;
}
