"use client";

import LogRocket from "logrocket";
import setupLogRocketReact from "logrocket-react";

const APP_ID = process.env.NEXT_PUBLIC_LOGROCKET_APP_ID?.trim();

let initialized = false;

export type LogRocketTraits = {
  uid: string;
  email?: string;
  name?: string;
};

export type TrackProps = Record<string, string | number | boolean>;

/** Initialize LogRocket session recording when APP_ID is set (browser only). */
export function initLogRocket(): boolean {
  if (initialized || !APP_ID || typeof window === "undefined") return initialized;
  LogRocket.init(APP_ID);
  setupLogRocketReact();
  initialized = true;
  return true;
}

export function identifyRecruiter(traits: LogRocketTraits): void {
  if (typeof window === "undefined" || !APP_ID) return;
  initLogRocket();
  if (!initialized) return;
  const { uid, email, name } = traits;
  LogRocket.identify(uid, {
    ...(email ? { email } : {}),
    ...(name ? { name } : {}),
  });
}

export function trackEvent(name: string, props?: TrackProps): void {
  if (typeof window === "undefined" || !APP_ID) return;
  initLogRocket();
  if (!initialized) return;
  if (props && Object.keys(props).length > 0) {
    LogRocket.track(name, props);
    return;
  }
  LogRocket.track(name);
}

export function logRocketReady(): boolean {
  return Boolean(APP_ID);
}
