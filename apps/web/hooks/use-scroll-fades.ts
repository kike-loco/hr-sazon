"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";

type FadeState = {
  fadeLeft: boolean;
  fadeRight: boolean;
  fadeTop: boolean;
  fadeBottom: boolean;
};

const EMPTY: FadeState = {
  fadeLeft: false,
  fadeRight: false,
  fadeTop: false,
  fadeBottom: false,
};

/** Track overflow edges so UI can show scroll hint fades. */
export function useScrollFades(ref: RefObject<HTMLElement | null>, active = true): FadeState {
  const [state, setState] = useState<FadeState>(EMPTY);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el || !active) {
      setState(EMPTY);
      return;
    }
    const { scrollLeft, scrollTop, clientWidth, clientHeight, scrollWidth, scrollHeight } = el;
    const eps = 2;
    setState({
      fadeLeft: scrollLeft > eps,
      fadeRight: scrollLeft + clientWidth < scrollWidth - eps,
      fadeTop: scrollTop > eps,
      fadeBottom: scrollTop + clientHeight < scrollHeight - eps,
    });
  }, [active, ref]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !active) {
      setState(EMPTY);
      return;
    }
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      el.removeEventListener("scroll", measure);
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [active, measure, ref]);

  return state;
}
