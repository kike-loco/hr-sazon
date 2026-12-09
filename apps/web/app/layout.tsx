import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { LogRocketProvider } from "@/components/logrocket-provider";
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
                <Shell>{children}</Shell>
              </TooltipProvider>
            </LogRocketProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
