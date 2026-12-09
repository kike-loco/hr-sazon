import { animate } from "animejs";

export const motionMs = 240;

export function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function showNow(node: HTMLElement) {
  node.style.removeProperty("opacity");
  node.style.removeProperty("transform");
}

export function enter(node: HTMLElement) {
  if (reducedMotion() || document.hidden) {
    showNow(node);
    return Promise.resolve();
  }
  const timer = window.setTimeout(() => showNow(node), motionMs + 80);
  return animate(node, {
    opacity: [0, 1],
    y: [12, 0],
    duration: motionMs,
    ease: "out(3)",
  }).then(() => {
    window.clearTimeout(timer);
    showNow(node);
  });
}

export function attention(node: HTMLElement) {
  if (reducedMotion()) return Promise.resolve();
  return animate(node, {
    x: [0, -8, 6, -3, 0],
    duration: motionMs,
    ease: "inOut(3)",
  }).then(() => {
    node.style.removeProperty("transform");
  });
}

export function leave(node: HTMLElement) {
  if (reducedMotion()) return Promise.resolve();
  return animate(node, {
    opacity: [1, 0],
    y: [0, 12],
    duration: motionMs,
    ease: "in(3)",
  }).then(() => undefined);
}

/** Right-docked panel: slide + fade from the right. */
export function enterPanel(node: HTMLElement) {
  if (reducedMotion() || document.hidden) {
    showNow(node);
    return Promise.resolve();
  }
  node.style.opacity = "0";
  const timer = window.setTimeout(() => showNow(node), motionMs + 80);
  return animate(node, {
    opacity: [0, 1],
    x: [28, 0],
    duration: motionMs,
    ease: "out(3)",
  }).then(() => {
    window.clearTimeout(timer);
    showNow(node);
  });
}

export function leavePanel(node: HTMLElement) {
  if (reducedMotion()) return Promise.resolve();
  return animate(node, {
    opacity: [1, 0],
    x: [0, 28],
    duration: motionMs,
    ease: "in(3)",
  }).then(() => undefined);
}

export function openDialog(dialog: HTMLDialogElement) {
  if (reducedMotion()) {
    if (!dialog.open) dialog.showModal();
    return Promise.resolve();
  }
  dialog.classList.remove("is-leaving");
  dialog.style.opacity = "0";
  if (!dialog.open) dialog.showModal();
  return enter(dialog);
}

export async function closeDialog(dialog: HTMLDialogElement | null) {
  if (!dialog?.open) return;
  dialog.classList.add("is-leaving");
  await leave(dialog);
  dialog.classList.remove("is-leaving");
  dialog.close();
  dialog.style.removeProperty("opacity");
  dialog.style.removeProperty("transform");
}
