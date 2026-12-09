"use client";

import { Languages, LogOut, Moon, MoreVertical, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { LanguageToggle } from "@/components/language-toggle";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Switch } from "@/components/ui/switch";

/** raggen NavUser — email, theme + language toggles in profile menu, logout. */
export function NavUser({
  email,
  onLeave,
}: {
  email: string;
  onLeave: () => void;
}) {
  const { isMobile } = useSidebar();
  const { resolvedTheme, setTheme } = useTheme();
  const t = useTranslations("nav");
  const tCommon = useTranslations("common");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
  }, []);

  if (!email) return null;

  const initials = email.slice(0, 2).toUpperCase();
  const isDark = ready && resolvedTheme === "dark";
  const recruiter = tCommon("recruiter");

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
              size="lg"
            >
              <Avatar className="h-8 w-8 rounded-lg grayscale" size="default">
                <AvatarFallback className="rounded-lg">{initials}</AvatarFallback>
              </Avatar>
              <div className="grid min-w-0 flex-1 text-left text-sm leading-tight">
                <span className="truncate font-normal">{recruiter}</span>
                <span className="truncate text-muted-foreground text-xs">{email}</span>
              </div>
              <MoreVertical className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
            side={isMobile ? "bottom" : "right"}
            sideOffset={4}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                <Avatar className="h-8 w-8 rounded-lg">
                  <AvatarFallback className="rounded-lg">{initials}</AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-normal">{recruiter}</span>
                  <span className="truncate text-muted-foreground text-xs">{email}</span>
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                className="flex cursor-default items-center justify-between gap-3"
                onSelect={(e) => e.preventDefault()}
              >
                <div className="flex flex-1 items-center gap-2">
                  {isDark ? (
                    <Moon className="h-4 w-4" />
                  ) : (
                    <Sun className="h-4 w-4" />
                  )}
                  <span>{t("theme")}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Sun
                    className={`h-4 w-4 ${!isDark ? "text-primary" : "text-muted-foreground"}`}
                  />
                  <Switch
                    aria-label={t("themeDark")}
                    checked={isDark}
                    onCheckedChange={(checked) =>
                      setTheme(checked ? "dark" : "light")
                    }
                  />
                  <Moon
                    className={`h-4 w-4 ${isDark ? "text-primary" : "text-muted-foreground"}`}
                  />
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem
                className="flex cursor-default items-center justify-between gap-3"
                onSelect={(e) => e.preventDefault()}
              >
                <div className="flex flex-1 items-center gap-2">
                  <Languages className="h-4 w-4" />
                  <span>{t("language")}</span>
                </div>
                <LanguageToggle
                  labels={{
                    language: t("language"),
                    en: t("localeEn"),
                    es: t("localeEs"),
                  }}
                />
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="flex cursor-pointer items-center gap-2" onClick={onLeave}>
              <LogOut className="h-4 w-4" />
              {t("signOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
