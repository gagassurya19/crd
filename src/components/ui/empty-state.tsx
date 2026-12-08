import type { ReactNode } from "react";
import { Inbox } from "lucide-react";

export function EmptyState({
  title,
  description,
  icon,
  action,
  compact = false,
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center rounded-lg border border-dashed border-line-strong bg-white text-center ${
        compact ? "px-4 py-6" : "px-6 py-10"
      }`}
    >
      <span className="flex size-10 items-center justify-center rounded-full bg-brand-50 text-brand-700">
        {icon ?? <Inbox aria-hidden="true" className="size-5" />}
      </span>
      <p className="mt-3 text-sm font-semibold text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
