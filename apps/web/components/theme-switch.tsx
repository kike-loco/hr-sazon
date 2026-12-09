"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";

const themeColor = { light: "#fcfcfc", dark: "#000000" };

export function ThemeSync() {
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    if (resolvedTheme !== "light" && resolvedTheme !== "dark") return;
    const color = themeColor[resolvedTheme];
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "theme-color");
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", color);
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  return null;
}

export function ThemeSwitch() {
  const { theme, setTheme } = useTheme();
  const t = useTranslations("theme");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
  }, []);

  const options = [
    { id: "light" as const, label: t("light") },
    { id: "dark" as const, label: t("dark") },
    { id: "system" as const, label: t("system") },
  ];

  return (
    <fieldset className="theme-switch">
      <legend>{t("legend")}</legend>
      {options.map((option) => (
        <button
          key={option.id}
          className="ghost"
          type="button"
          aria-pressed={ready && theme === option.id}
          onClick={() => setTheme(option.id)}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}
