"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { isLocalGraphHost } from "@/lib/graph-access";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  BriefcaseIcon,
  CalendarDaysIcon,
  GitBranchIcon,
  LayoutDashboardIcon,
  MessageSquareQuoteIcon,
  SettingsIcon,
} from "lucide-react";
import { BrandLockup } from "@/components/brand";
import { NavUser } from "@/components/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

const itemDefs = [
  { titleKey: "candidates" as const, href: "/candidatos", icon: LayoutDashboardIcon },
  { titleKey: "jobs" as const, href: "/jobs", icon: BriefcaseIcon },
  { titleKey: "calendar" as const, href: "/calendario", icon: CalendarDaysIcon },
  { titleKey: "graph" as const, href: "/graph", icon: GitBranchIcon },
  { titleKey: "prefills" as const, href: "/prefills", icon: MessageSquareQuoteIcon },
  { titleKey: "settings" as const, href: "/settings", icon: SettingsIcon },
];

/** raggen AppSidebar chrome — HR routes only (no org switcher). */
export function AppSidebar({
  email,
  graphHref,
  onLeave,
}: {
  email: string;
  graphHref: string | null;
  onLeave: () => void;
}) {
  const pathname = usePathname();
  const { setOpenMobile, isMobile } = useSidebar();
  const t = useTranslations("nav");
  const tGraph = useTranslations("graph");
  const tCommon = useTranslations("common");
  const [localGraphHost, setLocalGraphHost] = useState(true);

  useEffect(() => {
    setLocalGraphHost(isLocalGraphHost(window.location.hostname));
  }, []);

  const graphDisabled = localGraphHost || !graphHref;

  function closeMobile() {
    if (isMobile) setOpenMobile(false);
  }

  return (
    <Sidebar>
      <SidebarHeader className="border-border/50 border-b bg-linear-to-b from-background to-background/95 backdrop-blur-sm">
        <div className="mb-0.5 flex items-center px-2 py-1.5">
          <BrandLockup
            href="/candidatos"
            showSubtitle
            size="md"
            subtitle={tCommon("recruiting")}
            textClassName="text-primary"
          />
        </div>
      </SidebarHeader>
      <SidebarContent className="px-0">
        <SidebarGroup>
          <div className="mb-2 px-2 py-1">
            <span className="font-medium text-muted-foreground/70 text-xs uppercase tracking-wider">
              {t("navigation")}
            </span>
          </div>
          <SidebarMenu>
            {itemDefs.map((item) => {
              const graphItem = item.titleKey === "graph";
              const active = !graphItem && pathname === item.href;
              const Icon = item.icon;
              const title = t(item.titleKey);
              const disabled = graphItem && graphDisabled;
              const itemClass = `flex items-center gap-3 rounded-xl p-2 transition-all duration-300 ${
                active
                  ? "border border-primary/10 bg-primary/5 shadow-lg shadow-primary/5"
                  : "hover:border hover:border-border/50 hover:bg-muted/50"
              }`;
              const body = (
                <>
                  <div className="flex items-center justify-center">
                    <Icon
                      className={`h-4 w-4 ${
                        active
                          ? "text-primary"
                          : "text-muted-foreground transition-all duration-300 hover:text-primary"
                      }`}
                    />
                  </div>
                  <span
                    className={`font-normal transition-all duration-300 ${
                      active ? "font-medium text-primary" : "text-foreground/80"
                    }`}
                  >
                    {title}
                  </span>
                  {active && !disabled ? (
                    <div className="ml-auto h-2 w-2 animate-pulse rounded-full bg-primary" />
                  ) : null}
                </>
              );
              return (
                <SidebarMenuItem key={item.href}>
                  {disabled ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span
                          className={`${itemClass} cursor-not-allowed opacity-50`}
                          data-nav={item.titleKey}
                          data-nav-disabled="true"
                          aria-disabled="true"
                          tabIndex={0}
                          title={tGraph("onlyAvailableInProd")}
                        >
                          {body}
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="right">{tGraph("onlyAvailableInProd")}</TooltipContent>
                    </Tooltip>
                  ) : graphItem && graphHref ? (
                    <SidebarMenuButton asChild isActive={false}>
                      <a
                        className={itemClass}
                        href={graphHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-nav={item.titleKey}
                        data-graph-open="tab"
                        onClick={closeMobile}
                      >
                        {body}
                      </a>
                    </SidebarMenuButton>
                  ) : (
                    <SidebarMenuButton asChild isActive={active}>
                      <Link
                        className={itemClass}
                        href={item.href}
                        data-nav={item.titleKey}
                        aria-current={active ? "page" : undefined}
                        onClick={closeMobile}
                      >
                        {body}
                      </Link>
                    </SidebarMenuButton>
                  )}
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-border/50 border-t bg-linear-to-t from-background to-background/95 px-0 backdrop-blur-sm">
        <div className="mb-2 px-2 py-1">
          <span className="font-medium text-muted-foreground/70 text-xs uppercase tracking-wider">
            {t("user")}
          </span>
        </div>
        <NavUser email={email} onLeave={onLeave} />
      </SidebarFooter>
    </Sidebar>
  );
}
