import type { ReferralStatus } from "@/domain/referral";
import { STATUS_CLASS, STATUS_DOT, STATUS_LABEL } from "./status";

export function StatusBadge({ status }: { status: ReferralStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_CLASS[status]}`}
    >
      <span aria-hidden="true" className={`size-1.5 rounded-full ${STATUS_DOT[status]}`} />
      {STATUS_LABEL[status]}
    </span>
  );
}
