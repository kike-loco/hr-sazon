import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Legacy wrapper — login page now uses raggen sign-in layout directly. */
export function LoginForm({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return <div className={cn("login-panel", className)}>{children}</div>;
}
