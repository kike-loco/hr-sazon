"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { trackEvent } from "@/lib/logrocket-client";
import { googleSignIn } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Stage } from "@/components/stage";

type UpcomingEvent = {
  id: string;
  summary: string;
  start: string;
  end: string;
  htmlLink?: string;
};

type Phase = "loading" | "ready" | "auth" | "error";

function formatWhen(iso: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function embedSrc(email: string): string {
  return `https://calendar.google.com/calendar/embed?src=${encodeURIComponent(email)}&ctz=${encodeURIComponent("Europe/Madrid")}&mode=WEEK`;
}

export default function CalendarioPage() {
  const t = useTranslations("calendar");
  const [phase, setPhase] = useState<Phase>("loading");
  const [email, setEmail] = useState("");
  const [events, setEvents] = useState<UpcomingEvent[]>([]);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    trackEvent("calendar_view_opened");
    let stop = false;
    void (async () => {
      try {
        const sessionRes = await fetch("/api/session");
        if (!sessionRes.ok) {
          if (!stop) setPhase("auth");
          return;
        }
        const session = (await sessionRes.json()) as { email?: string };
        if (session.email) setEmail(session.email);

        const upcoming = await fetch("/api/calendar/upcoming");
        if (upcoming.status === 401) {
          if (!stop) setPhase("auth");
          return;
        }
        if (!upcoming.ok) {
          if (!stop) setPhase("error");
          return;
        }
        const body = (await upcoming.json()) as {
          events?: UpcomingEvent[];
          email?: string;
        };
        if (stop) return;
        if (body.email) setEmail(body.email);
        setEvents(body.events ?? []);
        setPhase("ready");
      } catch {
        if (!stop) setPhase("error");
      }
    })();
    return () => {
      stop = true;
    };
  }, [reloadKey]);

  async function reconnectCalendar() {
    setPhase("loading");
    try {
      const { idToken, googleAccessToken } = await googleSignIn();
      if (!googleAccessToken) throw new Error("calendar");
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken, googleAccessToken }),
      });
      if (!response.ok) throw new Error("auth");
      const body = (await response.json()) as { calendar?: boolean };
      if (!body.calendar) throw new Error("calendar");
      setReloadKey((value) => value + 1);
    } catch {
      setPhase("auth");
    }
  }

  return (
    <div className="calendar-page" data-page="calendario">
      <header className="calendar-head mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
          {t("title")}
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{t("lede")}</p>
      </header>

      <Stage show={phase === "loading"}>
        <div className="skeleton min-h-[320px] rounded-xl" aria-busy="true" />
      </Stage>

      <Stage show={phase === "auth"}>
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-6" role="alert">
          <p className="mb-4 text-sm text-zinc-800 dark:text-zinc-200">{t("reconnect")}</p>
          <Button type="button" variant="outline" onClick={() => void reconnectCalendar()}>
            {t("signInAgain")}
          </Button>
        </div>
      </Stage>

      <Stage show={phase === "error"}>
        <p className="text-sm text-zinc-600 dark:text-zinc-400" role="alert">
          {t("loadError")}
        </p>
      </Stage>

      <Stage show={phase === "ready"} className="calendar-stage">
        <div className="calendar-board">
          <div className="calendar-embed overflow-hidden rounded-xl border border-border/60 bg-background shadow-sm">
            {email ? (
              <iframe
                title={t("embedTitle")}
                src={embedSrc(email)}
                className="calendar-embed-frame w-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            ) : (
              <p className="p-6 text-sm text-muted-foreground">{t("noEmail")}</p>
            )}
          </div>

          <aside className="calendar-upcoming rounded-xl border border-border/60 bg-muted/20 p-4">
            <h2 className="mb-3 text-sm font-medium uppercase tracking-wider text-muted-foreground">
              {t("upcoming")}
            </h2>
            {events.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("emptyUpcoming")}</p>
            ) : (
              <ul className="space-y-3">
                {events.map((event) => (
                  <li key={event.id} className="border-b border-border/40 pb-3 last:border-0 last:pb-0">
                    <p className="text-sm font-medium text-foreground">{event.summary}</p>
                    <p className="text-xs text-muted-foreground">{formatWhen(event.start)}</p>
                    {event.htmlLink ? (
                      <a
                        className="mt-1 inline-block text-xs text-primary underline-offset-2 hover:underline"
                        href={event.htmlLink}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t("openInGoogle")}
                      </a>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      </Stage>
    </div>
  );
}
