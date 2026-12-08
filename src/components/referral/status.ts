import type { ReferralStatus } from "@/domain/referral";

/** UI labels (Bahasa Indonesia) and badge colours per status. */
export const STATUS_LABEL: Record<ReferralStatus, string> = {
  LEAD: "Lead",
  DIPROSES: "Diproses",
  BOOKED: "Booked",
  REVISI: "Revisi",
  TERVERIFIKASI: "Terverifikasi",
  BATAL: "Batal",
};

/** Badge surface + text. Always paired with the label, never colour alone. */
export const STATUS_CLASS: Record<ReferralStatus, string> = {
  LEAD: "bg-slate-100 text-slate-700 ring-slate-300",
  DIPROSES: "bg-brand-50 text-brand-800 ring-brand-100",
  BOOKED: "bg-warning-50 text-warning-700 ring-gold-100",
  REVISI: "bg-orange-50 text-orange-800 ring-orange-200",
  TERVERIFIKASI: "bg-success-50 text-success-700 ring-emerald-200",
  BATAL: "bg-neutral-100 text-neutral-600 ring-neutral-300",
};

/** Small dot colour used in badges, tiles and the timeline. */
export const STATUS_DOT: Record<ReferralStatus, string> = {
  LEAD: "bg-slate-400",
  DIPROSES: "bg-brand-700",
  BOOKED: "bg-gold-500",
  REVISI: "bg-orange-500",
  TERVERIFIKASI: "bg-success-700",
  BATAL: "bg-neutral-400",
};
