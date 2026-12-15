"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BrandLockup } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Stage } from "@/components/stage";
import { firebaseReady, googleSignIn } from "@/lib/firebase";
import { trackEvent } from "@/lib/logrocket-client";
import { sileo } from "sileo";

type Phase = "ready" | "loading" | "error" | "missing";

/** Visual clone of raggen.ai/sign-in (local: raggen/nextgen) — Google-only for HR. */
export default function LoginPage() {
  const router = useRouter();
  const t = useTranslations("login");
  const tCommon = useTranslations("common");
  const [phase, setPhase] = useState<Phase>(firebaseReady() ? "ready" : "missing");

  async function signIn() {
    setPhase("loading");
    sileo.info({ title: t("openingGoogle") });
    try {
      const { idToken, googleAccessToken } = await googleSignIn();
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken, googleAccessToken }),
      });
      if (!response.ok) throw new Error("auth");
      trackEvent("login_success");
      router.push("/candidatos");
      router.refresh();
    } catch {
      setPhase("error");
      sileo.error({ title: t("googleFailedRetry") });
    }
  }

  return (
    <div className="relative flex h-screen w-screen overflow-hidden" data-page="login">
      <div className="login lg:w-1/3">
        <div className="login-panel">
          <div className="mb-12">
            <BrandLockup
              href="/login"
              markId="login-mark"
              markAlt="HR"
              size="sm"
              subtitle={tCommon("recruiting")}
              showSubtitle
            />
          </div>

          <h1 className="mb-2 text-3xl font-semibold text-zinc-900 dark:text-white" data-page-title="login">
            {t("title")}
          </h1>
          <p className="mb-8 text-zinc-600 dark:text-zinc-400">
            {t("lede")}
          </p>

          <Stage show={phase === "missing"}>
            <p className="login-alert" role="alert">{t("missingConfig")}</p>
          </Stage>

          <Stage show={phase === "loading"} className="login-action">
            <div className="skeleton" aria-busy="true" inert aria-hidden="true">
              <p>{t("continueWithGoogle")}</p>
            </div>
          </Stage>
          <Stage show={phase === "ready" || phase === "error"} className="login-action">
            <Button
              type="button"
              size="lg"
              variant="outline"
              aria-label={t("continueWithGoogle")}
              data-action="google-sign-in"
              disabled={phase === "loading"}
              className="w-full border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800"
              onClick={() => void signIn()}
            >
              <svg aria-hidden="true" className="mr-2 h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              {t("continueWithGoogle")}
            </Button>
          </Stage>
        </div>
      </div>

      <div className="login-lava relative hidden overflow-hidden lg:flex lg:w-2/3" aria-hidden="true">
        <div className="absolute inset-0 bg-white dark:bg-zinc-950" />
        <div
          className="absolute bottom-0 left-[15%] h-[500px] w-[400px] animate-lava-blob animate-lava-rise bg-linear-to-br from-primary/40 via-primary/35 to-primary/30"
          style={{ animationDelay: "0s", filter: "blur(50px)" }}
        />
        <div
          className="absolute bottom-0 left-[45%] h-[450px] w-[350px] animate-lava-blob animate-lava-rise bg-linear-to-br from-primary/40 via-primary/35 to-primary/30"
          style={{ animationDelay: "2s", animationDuration: "13s", filter: "blur(45px)" }}
        />
        <div
          className="absolute right-[20%] bottom-0 h-[400px] w-[300px] animate-lava-blob animate-lava-rise bg-linear-to-br from-teal-500/40 via-cyan-500/35 to-teal-400/30"
          style={{ animationDelay: "4s", animationDuration: "11s", filter: "blur(40px)" }}
        />
        <div
          className="absolute top-0 left-[30%] h-[480px] w-[380px] animate-lava-blob animate-lava-fall bg-linear-to-br from-cyan-500/40 via-green-500/35 to-cyan-400/30"
          style={{ animationDelay: "1s", animationDuration: "15s", filter: "blur(48px)" }}
        />
        <div
          className="absolute top-0 right-[35%] h-[420px] w-[320px] animate-lava-blob animate-lava-fall bg-linear-to-br from-primary/40 via-primary/35 to-primary/30"
          style={{ animationDelay: "3s", animationDuration: "13s", filter: "blur(42px)" }}
        />
        <div
          className="absolute top-[30%] left-[60%] h-[350px] w-[280px] animate-lava-blob bg-linear-to-br from-primary/35 via-primary/30 to-primary/25"
          style={{ animationDelay: "2.5s", animationDuration: "10s", filter: "blur(38px)" }}
        />
      </div>
    </div>
  );
}
