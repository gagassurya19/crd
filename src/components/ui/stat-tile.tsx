import Link from "next/link";
import type { ReactNode } from "react";

/**
 * One number with its label. `accent` draws a left rule (not colour alone:
 * the caption carries the meaning). Rendered as a link when `href` is set.
 */
export function StatTile({
  label,
  value,
  caption,
  href,
  accent,
  icon,
}: {
  label: ReactNode;
  value: ReactNode;
  caption?: ReactNode;
  href?: string;
  accent?: "brand" | "gold" | "warning" | "danger" | "success";
  icon?: ReactNode;
}) {
  const rule = accent
    ? {
        brand: "before:bg-brand-700",
        gold: "before:bg-gold-500",
        warning: "before:bg-warning-700",
        danger: "before:bg-danger-700",
        success: "before:bg-success-700",
      }[accent]
    : "before:bg-transparent";
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        {icon && <span className="text-subtle">{icon}</span>}
      </div>
      <span className="mt-1 block text-2xl font-semibold text-ink tabular-nums">{value}</span>
      {caption && <span className="mt-0.5 block text-xs text-muted">{caption}</span>}
    </>
  );
  const cls = `relative block overflow-hidden rounded-lg border border-line bg-white p-3 shadow-card before:absolute before:inset-y-0 before:left-0 before:w-1 ${rule}`;
  return href ? (
    <Link
      href={href}
      className={`${cls} transition-colors hover:border-brand-600 hover:bg-brand-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700`}
    >
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
