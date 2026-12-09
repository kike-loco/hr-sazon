"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";

/** Deterministic SVG that reads as a QR placeholder when the bridge has no PNG. */
export function DummyQr({ size = 280 }: { size?: number }) {
  const t = useTranslations("a11y");
  const cells = 25;
  const quiet = 2;
  const grid = cells + quiet * 2;
  const unit = size / grid;

  function bit(x: number, y: number) {
    if (x < 0 || y < 0 || x >= cells || y >= cells) return false;
    const inFinder =
      (x < 7 && y < 7) ||
      (x >= cells - 7 && y < 7) ||
      (x < 7 && y >= cells - 7);
    if (inFinder) {
      const lx = x < 7 ? x : x - (cells - 7);
      const ly = y < 7 ? y : y - (cells - 7);
      const edge = lx === 0 || ly === 0 || lx === 6 || ly === 6;
      const core = lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4;
      return edge || core;
    }
    if (y === 6 || x === 6) return (x + y) % 2 === 0;
    const n = (x * 17 + y * 29 + x * y) % 11;
    return n < 5;
  }

  const rects: ReactNode[] = [];
  for (let y = 0; y < cells; y += 1) {
    for (let x = 0; x < cells; x += 1) {
      if (!bit(x, y)) continue;
      rects.push(
        <rect
          key={`${x}-${y}`}
          x={(x + quiet) * unit}
          y={(y + quiet) * unit}
          width={unit}
          height={unit}
          fill="currentColor"
        />,
      );
    }
  }

  return (
    <svg
      data-qr-surface="dummy"
      data-qr-dummy="true"
      role="img"
      aria-label={t("demoQr")}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="dummy-qr"
    >
      <rect width={size} height={size} fill="#fff" />
      <g className="text-zinc-900">{rects}</g>
    </svg>
  );
}
