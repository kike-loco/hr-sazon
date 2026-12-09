"use client";

import { useEffect, useRef } from "react";
import { animate, stagger } from "animejs";
import { reducedMotion } from "@/lib/motion";

export function NuriaMark({ thinking = false }: { thinking?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const bars = node.querySelectorAll("i");
    if (!thinking || reducedMotion()) {
      bars.forEach((bar) => {
        (bar as HTMLElement).style.removeProperty("transform");
      });
      return;
    }
    const animation = animate(bars, {
      scaleY: [0.45, 1],
      delay: stagger(90),
      loop: true,
      alternate: true,
      duration: 420,
      ease: "inOut(3)",
    });
    return () => {
      animation?.pause?.();
    };
  }, [thinking]);

  return (
    <span ref={ref} className={thinking ? "nuria-mark is-thinking" : "nuria-mark"} aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}
