"use client";

import { useEffect } from "react";
import { initLogRocket } from "@/lib/logrocket-client";

/** Initializes LogRocket session recording when `NEXT_PUBLIC_LOGROCKET_APP_ID` is set. */
export function LogRocketProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    initLogRocket();
  }, []);

  return <>{children}</>;
}
