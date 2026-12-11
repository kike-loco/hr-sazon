import confetti from "canvas-confetti";

/** Fire a short celebration when a candidate is hired. Honors reduced motion. */
export function celebrateHire() {
  if (typeof window === "undefined") return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const burst = (originX: number) => {
    void confetti({
      particleCount: 70,
      spread: 68,
      startVelocity: 38,
      origin: { x: originX, y: 0.65 },
      disableForReducedMotion: true,
    });
  };

  burst(0.25);
  burst(0.75);
}
