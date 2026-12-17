"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { firebaseSignOut } from "@/lib/firebase";
import { identifyRecruiter, trackEvent } from "@/lib/logrocket-client";
import { enter } from "@/lib/motion";
import { WA_SETUP_HREF } from "@/lib/wa-ready";
import { startWaSetupTour } from "@/lib/wa-link-tour";
import { useWaReady } from "@/hooks/use-wa-ready";
import { AppSidebar } from "./app-sidebar";
import { BrandLockup } from "./brand";
import { SiteHeader } from "./site-header";
import { Stage } from "./stage";
import { ThemeSwitch } from "./theme-switch";
import { SidebarInset, SidebarProvider } from "./ui/sidebar";

function RouteBody({ path, children }: { path: string; children: React.ReactNode }) {
  const latest = useRef(children);
  latest.current = children;
  const first = useRef(true);
  const [view, setView] = useState(children);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      setView(latest.current);
      return;
    }
    setView(latest.current);
  }, [path]);

  return <Stage key={path}>{view}</Stage>;
}

function isPublic(path: string) {
  return path === "/login" || path === "/chat" || path.startsWith("/chat/") || path === "/perfil" || path.startsWith("/perfil/");
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const t = useTranslations("common");
  const tWa = useTranslations("waTour");
  const [who, setWho] = useState("");
  const [graphHref, setGraphHref] = useState<string | null>(null);
  const bar = useRef<HTMLElement>(null);
  const setupTourRef = useRef<{ destroy: () => void } | null>(null);
  const recruiter = !isPublic(path);
  const waReady = useWaReady();
  const lockContent = recruiter && waReady === false && path !== "/candidatos";

  useEffect(() => {
    if (bar.current) void enter(bar.current);
  }, [path, recruiter]);

  useEffect(() => {
    void fetch("/api/session").then(async (response) => {
      if (!response.ok) {
        setWho("");
        setGraphHref(null);
        return;
      }
      const body = (await response.json()) as {
        email: string;
        name?: string;
        uid?: string;
        graphStudioUrl?: string | null;
      };
      setWho(body.email);
      setGraphHref(typeof body.graphStudioUrl === "string" && body.graphStudioUrl ? body.graphStudioUrl : null);
      if (body.uid || body.email) {
        identifyRecruiter({
          uid: body.uid || body.email,
          email: body.email,
          name: body.name,
        });
      }
      if (path === "/calendario") {
        trackEvent("calendar_view_opened");
      }
    });
  }, [path]);

  useEffect(() => {
    if (!lockContent) {
      setupTourRef.current?.destroy();
      setupTourRef.current = null;
      return;
    }
    let cancelled = false;
    let attempts = 0;
    function tryStart() {
      if (cancelled) return;
      if (!document.querySelector("#contenido")) {
        if (attempts < 40) {
          attempts += 1;
          window.setTimeout(tryStart, 50);
        }
        return;
      }
      setupTourRef.current?.destroy();
      setupTourRef.current = startWaSetupTour({
        title: tWa("setupTitle"),
        description: tWa("setupDescription"),
        action: tWa("setupAction"),
        onSetup: () => {
          setupTourRef.current?.destroy();
          setupTourRef.current = null;
          router.push(WA_SETUP_HREF);
        },
      });
    }
    tryStart();
    return () => {
      cancelled = true;
      setupTourRef.current?.destroy();
      setupTourRef.current = null;
    };
  }, [lockContent, path, router, tWa]);

  async function leave() {
    await fetch("/api/session", { method: "DELETE" });
    await firebaseSignOut().catch(() => undefined);
    setWho("");
    setGraphHref(null);
    router.push("/login");
    router.refresh();
  }

  const view = <RouteBody path={path}>{children}</RouteBody>;

  if (path === "/login") {
    return (
      <main id="contenido" className="login-frame">
        {children}
      </main>
    );
  }

  if (!recruiter) {
    return (
      <>
        <a className="skip" href="#contenido">{t("skipToContent")}</a>
        <header className="bar" ref={bar}>
          <BrandLockup />
          <ThemeSwitch />
        </header>
        <main id="contenido" className="wrap">{view}</main>
      </>
    );
  }

  return (
    <>
      <a className="skip" href="#contenido">{t("skipToContent")}</a>
      <SidebarProvider>
        <AppSidebar email={who} graphHref={graphHref} onLeave={() => void leave()} />
        <SidebarInset>
          <SiteHeader />
          <div
            id="contenido"
            className="wrap"
            data-wa-content={lockContent ? "locked" : undefined}
            inert={lockContent ? true : undefined}
          >
            {view}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </>
  );
}
