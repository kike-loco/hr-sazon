"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  candidateAvatarDataUri,
  candidateAvatarSeed,
} from "@/lib/candidate-avatar";
import { cn } from "@/lib/utils";

function initialsOf(name?: string, phone?: string): string {
  const source = name?.trim() || phone?.trim() || "?";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function CandidateAvatar({
  id,
  name,
  phone,
  gender,
  size = "default",
  className,
}: {
  id: string;
  name?: string;
  phone?: string;
  gender?: string;
  size?: "default" | "sm" | "lg";
  className?: string;
}) {
  const t = useTranslations("a11y");
  const tCommon = useTranslations("common");
  const src = useMemo(
    () =>
      candidateAvatarDataUri(
        candidateAvatarSeed({ id, name, phone, gender }),
        128,
        gender,
      ),
    [id, name, phone, gender],
  );
  const label = name?.trim() || phone?.trim() || tCommon("candidate");

  return (
    <Avatar
      className={cn("candidate-avatar shrink-0", className)}
      size={size}
      data-candidate-avatar={id}
      data-avatar-gender={gender?.trim() || "unset"}
    >
      <AvatarImage alt="" src={src} />
      <AvatarFallback aria-hidden="true">{initialsOf(name, phone)}</AvatarFallback>
      <span className="sr-only">{t("avatar", { name: label })}</span>
    </Avatar>
  );
}
