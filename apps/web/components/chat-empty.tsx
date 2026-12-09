import type { ComponentType, ReactNode, SVGProps } from "react";

type EmptyIcon = ComponentType<SVGProps<SVGSVGElement> & { brand?: boolean }>;

/** Centered empty-state for the candidatos chat side panel. */
export function ChatEmpty({
  icon: Icon,
  children,
}: {
  icon: EmptyIcon;
  children: ReactNode;
}) {
  return (
    <div className="chat-empty">
      <Icon className="chat-empty-icon" aria-hidden="true" brand />
      <p className="chat-empty-copy">{children}</p>
    </div>
  );
}
