"use client";

import { useEffect } from "react";
import LogRocket from "logrocket";
import setupLogRocketReact from "logrocket-react";

const APP_ID = process.env.NEXT_PUBLIC_LOGROCKET_APP_ID?.trim();

let initialized = false;

function initLogRocket() {
  if (initialized || !APP_ID || typeof window === "undefined") return;
  LogRocket.init(APP_ID);
  setupLogRocketReact();
  initialized = true;
}

/** Initializes LogRocket when `NEXT_PUBLIC_LOGROCKET_APP_ID` is set. */
export function LogRocketProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    initLogRocket();
  }, []);

  return <>{children}</>;
}
