"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

/** raggen SiteHeader — trigger + breadcrumb chrome for the dashboard. */
export function SiteHeader() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);
  const t = useTranslations("nav");

  const labels: Record<string, string> = {
    candidatos: t("candidates"),
    graph: t("graph"),
    jobs: t("jobs"),
    prefills: t("prefills"),
    settings: t("settings"),
  };

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-16">
      <div className="flex w-full items-center gap-1 px-4 py-2 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator className="mx-2 data-[orientation=vertical]:h-4" orientation="vertical" />
        <div className="flex-1">
          <Breadcrumb className="w-full" data-nav="breadcrumb">
            <BreadcrumbList>
              <BreadcrumbItem>
                <Link
                  className="transition-colors hover:text-zinc-950 dark:hover:text-zinc-50"
                  href="/candidatos"
                  data-nav-crumb="home"
                >
                  {t("home")}
                </Link>
              </BreadcrumbItem>
              {segments.length > 0 ? <BreadcrumbSeparator /> : null}
              {segments.map((segment, index) => (
                <div key={segment} className="flex items-center">
                  <BreadcrumbItem>
                    <Link
                      className="transition-colors hover:text-zinc-950 dark:hover:text-zinc-50"
                      href={`/${segments.slice(0, index + 1).join("/")}`}
                    >
                      {labels[segment] ?? segment.charAt(0).toUpperCase() + segment.slice(1)}
                    </Link>
                  </BreadcrumbItem>
                  {index < segments.length - 1 ? <BreadcrumbSeparator /> : null}
                </div>
              ))}
            </BreadcrumbList>
          </Breadcrumb>
        </div>
      </div>
    </header>
  );
}
