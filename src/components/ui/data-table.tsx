import type { ReactNode } from "react";

/** Horizontal-scroll wrapper + consistent table styling for data lists. */
export function DataTable({
  children,
  caption,
  minWidth = "min-w-[36rem]",
}: {
  children: ReactNode;
  caption?: string;
  minWidth?: string;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-white shadow-card">
      <table className={`w-full ${minWidth} border-collapse text-sm`}>
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}

export function Th({ children, align = "left" }: { children?: ReactNode; align?: "left" | "right" }) {
  return (
    <th
      scope="col"
      className={`border-b border-line bg-canvas px-3 py-2 text-xs font-semibold tracking-wide text-muted uppercase ${
        align === "right" ? "text-right" : "text-left"
      }`}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  align = "left",
  className = "",
}: {
  children?: ReactNode;
  align?: "left" | "right";
  className?: string;
}) {
  return (
    <td
      className={`border-b border-line px-3 py-2.5 text-ink ${align === "right" ? "text-right tabular-nums" : ""} ${className}`}
    >
      {children}
    </td>
  );
}

/** Row class: subtle hover, last row without border handled by the wrapper's rounded edge. */
export const trClass = "transition-colors hover:bg-brand-50/50 [&:last-child>td]:border-b-0";
