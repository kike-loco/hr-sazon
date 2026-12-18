import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { JobsGraphqlProvider } from "@/components/jobs-graphql-provider";
import { LogRocketProvider } from "@/components/logrocket-provider";
import { LocalDummyModal } from "@/components/local-dummy-modal";
import { LocalWaBootstrap } from "@/components/local-wa-bootstrap";
import { Shell } from "@/components/shell";
import { SileoToaster } from "@/components/sileo-toaster";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeSync } from "@/components/theme-switch";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  return {
    title: t("title"),
    description: t("description"),
    icons: {
      icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
      apple: [{ url: "/icon.svg" }],
    },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html lang={locale} className={cn(outfit.variable, "antialiased")} suppressHydrationWarning>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ThemeProvider>
            <LogRocketProvider>
              <ThemeSync />
              <SileoToaster />
              <TooltipProvider>
                <JobsGraphqlProvider>
                  <LocalWaBootstrap />
                  <Shell>{children}</Shell>
                  <LocalDummyModal />
                </JobsGraphqlProvider>
              </TooltipProvider>
            </LogRocketProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
