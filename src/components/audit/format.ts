/**
 * Human wording for audit_logs rows. Pure functions: the raw row is still shown
 * on the page ("Data mentah"), this only makes it readable.
 */
import { STATUS_LABEL } from "@/components/referral/status";
import type { ReferralStatus } from "@/domain/referral";

export const ACTION_LABEL: Record<string, string> = {
  "referral.T1": "Catat lead",
  "referral.T2": "Ambil lead",
  "referral.T3": "Ganti pemroses",
  "referral.T4": "Batalkan referral",
  "referral.T5": "Tandai Booked",
  "referral.T6": "Verifikasi",
  "referral.T7": "Kembalikan untuk revisi",
  "referral.T8": "Kirim ulang",
  "referral.T9": "Batalkan referral terverifikasi",
  "referral.referrer_change": "Ganti perujuk (sengketa)",
  "referral.verifier_reassign": "Alihkan verifikator",
  "referral.export": "Ekspor data referral",
  "dispute.create": "Ajukan sengketa",
  "dispute.decide": "Putuskan sengketa",
  "attachment.upload": "Unggah lampiran",
  "attachment.delete": "Hapus lampiran",
  "attachment.download": "Buka lampiran",
  "user.create": "Tambah personel",
  "user.update": "Ubah personel",
  "user.password_reset": "Atur ulang password",
  "product.create": "Tambah produk",
  "product.update": "Ubah produk",
  "config.update": "Ubah konfigurasi",
};

export function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action;
}

export type ActionCategory = "Referral" | "Sengketa" | "Lampiran" | "Personel" | "Produk" | "Konfigurasi" | "Lainnya";

export function actionCategory(action: string): ActionCategory {
  const prefix = action.split(".")[0];
  switch (prefix) {
    case "referral":
      return "Referral";
    case "dispute":
      return "Sengketa";
    case "attachment":
      return "Lampiran";
    case "user":
      return "Personel";
    case "product":
      return "Produk";
    case "config":
      return "Konfigurasi";
    default:
      return "Lainnya";
  }
}

const ENTITY_LABEL: Record<string, string> = {
  referral: "Referral",
  dispute: "Sengketa",
  user: "Personel",
  product: "Produk",
  app_config: "Konfigurasi",
};

export function entityLabel(entity: string): string {
  return ENTITY_LABEL[entity] ?? entity;
}

/** Where the affected record can be opened, if it has a page. */
export function entityHref(entity: string, entityId: string | null): string | null {
  if (!entityId) return null;
  switch (entity) {
    case "referral":
      return `/referral/${entityId}`;
    case "user":
      return "/admin/user";
    case "product":
      return "/admin/produk";
    case "app_config":
      return "/admin/konfigurasi";
    case "dispute":
      return "/sengketa";
    default:
      return null;
  }
}

/** First 8 characters of a UUID, for display; config keys are shown whole. */
export function shortId(id: string): string {
  return /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id) ? id.slice(0, 8) : id;
}

export interface DetailLine {
  label: string;
  from?: string;
  to?: string;
  value?: string;
}

const FIELD_LABEL: Record<string, string> = {
  name: "Nama",
  positionCode: "Jabatan",
  employmentStatus: "Status kepegawaian",
  active: "Aktif",
  category: "Kategori",
  retentionMonths: "Masa retensi (bulan)",
  staffCode: "Kode staf",
};

const DECISION_LABEL: Record<string, string> = {
  TETAP_PERUJUK_PERTAMA: "Tetap ke perujuk pertama",
  DIPINDAH_KE_PENGAJU: "Dipindah ke pengaju",
};

function isStatus(v: unknown): v is ReferralStatus {
  return typeof v === "string" && v in STATUS_LABEL;
}

function show(v: unknown, names: ReadonlyMap<string, string>): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Ya" : "Tidak";
  if (typeof v === "string") return names.get(v) ?? (isStatus(v) ? STATUS_LABEL[v] : v);
  if (typeof v === "number") return String(v);
  if (Array.isArray(v) && v.every((x) => typeof x === "string")) return v.join(", ");
  return JSON.stringify(v);
}

function record(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

const EXPORT_PERIOD_LABEL: Record<string, string> = { mingguan: "Mingguan", bulanan: "Bulanan", tahunan: "Tahunan" };
const EXPORT_BASIS_LABEL: Record<string, string> = { lead: "Tanggal lead", verifikasi: "Tanggal terverifikasi" };

function describeExport(d: Record<string, unknown>): DetailLine[] {
  const lines: DetailLine[] = [];
  if (typeof d.period === "string") lines.push({ label: "Periode", value: EXPORT_PERIOD_LABEL[d.period] ?? d.period });
  if (typeof d.from === "string" && typeof d.until === "string") {
    lines.push({ label: "Rentang", value: `${d.from} s.d. ${d.until}` });
  }
  if (typeof d.basis === "string") lines.push({ label: "Dasar tanggal", value: EXPORT_BASIS_LABEL[d.basis] ?? d.basis });
  lines.push({ label: "Status", value: isStatus(d.status) ? STATUS_LABEL[d.status] : "Semua" });
  if (typeof d.rows === "number") lines.push({ label: "Jumlah baris", value: String(d.rows) });
  if (typeof d.fullCustomerData === "boolean") {
    lines.push({ label: "Data nasabah", value: d.fullCustomerData ? "Lengkap" : "Disamarkan" });
  }
  return lines;
}

/**
 * Readable summary of `details`. `names` maps user ids to names so ids in the
 * payload (processor, verifier, referrer) are shown as people.
 */
export function describeDetails(
  action: string,
  details: unknown,
  names: ReadonlyMap<string, string> = new Map(),
): DetailLine[] {
  const d = record(details);
  if (!d) return [];
  const lines: DetailLine[] = [];

  if (action.startsWith("referral.T") && "from" in d && "to" in d) {
    lines.push({ label: "Status", from: show(d.from, names), to: show(d.to, names) });
  }
  if ((action === "referral.referrer_change" || action === "referral.verifier_reassign" || action === "config.update") && "to" in d) {
    const label = action === "config.update" ? "Nilai" : action === "referral.referrer_change" ? "Perujuk" : "Verifikator";
    lines.push({ label, from: show(d.from, names), to: show(d.to, names) });
  }
  if ("fromProcessor" in d || "toProcessor" in d) {
    lines.push({ label: "Pemroses", from: show(d.fromProcessor, names), to: show(d.toProcessor, names) });
  }
  if ("fromReferrer" in d || "toReferrer" in d) {
    lines.push({ label: "Perujuk", from: show(d.fromReferrer, names), to: show(d.toReferrer, names) });
  }
  if (typeof d.verifierId === "string") lines.push({ label: "Verifikator", value: show(d.verifierId, names) });
  if (typeof d.decision === "string") lines.push({ label: "Keputusan", value: DECISION_LABEL[d.decision] ?? d.decision });

  const changes = record(d.changes);
  if (changes) {
    for (const [field, change] of Object.entries(changes)) {
      const c = record(change);
      if (!c) continue;
      lines.push({ label: FIELD_LABEL[field] ?? field, from: show(c.from, names), to: show(c.to, names) });
    }
  }

  if (Array.isArray(d.reward)) {
    const parts = d.reward
      .map((e) => record(e))
      .filter((e): e is Record<string, unknown> => e !== null)
      .map((e) => `${show(e.userId, names)} ${typeof e.amount === "number" && e.amount > 0 ? "+" : ""}${show(e.amount, names)}`);
    if (parts.length) lines.push({ label: "Poin", value: parts.join(" · ") });
  }
  if (d.clawback === true) lines.push({ label: "Poin", value: "Ditarik kembali" });
  if (d.possibleDuplicate === true) lines.push({ label: "Catatan", value: "Kemungkinan duplikat" });
  if (action === "referral.export") lines.push(...describeExport(d));
  if (typeof d.mimeType === "string") lines.push({ label: "Tipe file", value: d.mimeType });
  if (typeof d.sizeBytes === "number") lines.push({ label: "Ukuran", value: `${Math.max(1, Math.round(d.sizeBytes / 1024))} KB` });
  if (typeof d.reason === "string" && d.reason) lines.push({ label: "Alasan", value: d.reason });
  if (typeof d.note === "string" && d.note) lines.push({ label: "Catatan", value: d.note });

  return lines;
}
