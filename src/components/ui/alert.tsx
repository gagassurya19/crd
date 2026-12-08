import type { ReactNode } from "react";
import { AlertTriangle, CircleCheck, Info, OctagonAlert } from "lucide-react";

type Tone = "info" | "warning" | "danger" | "success";

const STYLE: Record<Tone, string> = {
  info: "border-brand-100 bg-brand-50 text-brand-900",
  warning: "border-gold-100 bg-warning-50 text-warning-800",
  danger: "border-red-200 bg-danger-50 text-danger-800",
  success: "border-emerald-200 bg-success-50 text-success-700",
};

const ICON: Record<Tone, typeof Info> = {
  info: Info,
  warning: AlertTriangle,
  danger: OctagonAlert,
  success: CircleCheck,
};

/** Inline message with an icon, so the tone is never carried by colour alone. */
export function Alert({
  tone = "info",
  title,
  children,
  action,
  role,
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  role?: "alert" | "status";
}) {
  const Icon = ICON[tone];
  return (
    <div role={role} className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${STYLE[tone]}`}>
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? "mt-0.5" : ""}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
