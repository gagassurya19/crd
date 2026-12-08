/**
 * Referral export for reconciliation with head office (/ekspor).
 *
 * Only branch_manager and bbc may export: both can already see every
 * referral (TECH_SPEC access matrix "Lihat referral: Semua"). The role is
 * checked here as well as on the page and the download route, and every query
 * runs through withUser(), so RLS still decides which rows are visible.
 *
 * Phone, CIF and account numbers are masked (••••1234) unless the caller asks
 * for full values. Every file built is written to audit_logs in the same
 * transaction, including whether full values were included.
 *
 * No Next.js imports, so tests call these functions as direct requests.
 */
import { and, asc, eq, gte, lt, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Tx, WithUser } from "@/db/client";
import { auditLogs, positions, products, referrals, users } from "@/db/schema";
import {
  EXPORT_MAX_ROWS,
  exportFileName,
  toCsv,
  type CsvValue,
  type ExportParams,
} from "@/domain/export";
import type { ReferralStatus } from "@/domain/referral";
import { displayPoints } from "@/domain/reward";
import { APP_TIMEZONE } from "@/lib/dates";
import { maskTail } from "@/lib/mask";
import { rolesOf } from "./queries";

const referrer = alias(users, "referrer");
const referrerPosition = alias(positions, "referrer_position");
const processor = alias(users, "processor");
const verifier = alias(users, "verifier");

/** Rows shown on the page before downloading. */
export const EXPORT_PREVIEW_ROWS = 20;

export interface ExportRow {
  id: string;
  leadDate: string;
  productName: string;
  productCategory: string;
  status: ReferralStatus;
  referrerCode: string;
  referrerName: string;
  referrerPosition: string;
  processorCode: string;
  processorName: string;
  verifierName: string | null;
  customerNickname: string | null;
  phone: string | null;
  cif: string | null;
  accountNumber: string | null;
  applicationNumber: string | null;
  nominal: string | null;
  bookedAt: Date | null;
  verifiedAt: Date | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  possibleDuplicate: boolean;
  /** Net reward points (entitlements minus clawbacks), rounded for display. */
  rewardPoints: number;
}

export interface ExportSummary {
  total: number;
  byStatus: Record<ReferralStatus, number>;
  rewardPoints: number;
  /** True when more rows matched than EXPORT_MAX_ROWS. */
  truncated: boolean;
}

export interface ExportPreview {
  summary: ExportSummary;
  /** First rows, always masked. */
  rows: ExportRow[];
}

export interface ExportFile {
  fileName: string;
  csv: string;
  rowCount: number;
}

async function canExport(tx: Tx, userId: string): Promise<boolean> {
  const roles = await rolesOf(tx, userId);
  return roles.includes("branch_manager") || roles.includes("bbc");
}

/** Start of a Jakarta calendar day as an instant (for timestamptz columns). */
const jakartaMidnight = (date: string) => sql`(${date}::date)::timestamp AT TIME ZONE ${APP_TIMEZONE}`;

function periodFilter(p: ExportParams): SQL | undefined {
  const { start, endExclusive } = p.range;
  const inPeriod =
    p.basis === "lead"
      ? and(gte(referrals.leadDate, start), lt(referrals.leadDate, endExclusive))
      : and(gte(referrals.verifiedAt, jakartaMidnight(start)), lt(referrals.verifiedAt, jakartaMidnight(endExclusive)));
  return p.status ? and(inPeriod, eq(referrals.status, p.status)) : inPeriod;
}

function mask<T extends ExportRow>(row: T): T {
  return { ...row, phone: maskTail(row.phone), cif: maskTail(row.cif), accountNumber: maskTail(row.accountNumber) };
}

/** Up to EXPORT_MAX_ROWS + 1 rows, oldest first (the extra row only signals truncation). */
async function loadRows(tx: Tx, p: ExportParams): Promise<ExportRow[]> {
  const rewardTotal = sql<string | null>`(select sum(rl.amount) from reward_ledger rl where rl.referral_id = ${referrals.id})`;
  const rows = await tx
    .select({
      id: referrals.id,
      leadDate: referrals.leadDate,
      productName: products.name,
      productCategory: products.category,
      status: referrals.status,
      referrerCode: referrer.staffCode,
      referrerName: referrer.name,
      referrerPosition: referrerPosition.name,
      processorCode: processor.staffCode,
      processorName: processor.name,
      verifierName: verifier.name,
      customerNickname: referrals.customerNickname,
      phone: referrals.customerPhone,
      cif: referrals.cif,
      accountNumber: referrals.accountNumber,
      applicationNumber: referrals.applicationNumber,
      nominal: referrals.nominal,
      bookedAt: referrals.bookedAt,
      verifiedAt: referrals.verifiedAt,
      cancelledAt: referrals.cancelledAt,
      cancelReason: referrals.cancelReason,
      possibleDuplicate: referrals.possibleDuplicate,
      rewardTotal,
    })
    .from(referrals)
    .innerJoin(products, eq(products.id, referrals.productId))
    .innerJoin(referrer, eq(referrer.id, referrals.referrerId))
    .innerJoin(referrerPosition, eq(referrerPosition.code, referrer.positionCode))
    .innerJoin(processor, eq(processor.id, referrals.processorId))
    .leftJoin(verifier, eq(verifier.id, referrals.verifierId))
    .where(periodFilter(p))
    .orderBy(asc(referrals.leadDate), asc(referrals.createdAt), asc(referrals.id))
    .limit(EXPORT_MAX_ROWS + 1);
  return rows.map(({ rewardTotal: total, ...r }) => ({ ...r, rewardPoints: displayPoints(total ?? "0") }));
}

function summarize(rows: ExportRow[], truncated: boolean): ExportSummary {
  const byStatus: Record<ReferralStatus, number> = { LEAD: 0, DIPROSES: 0, BOOKED: 0, REVISI: 0, TERVERIFIKASI: 0, BATAL: 0 };
  let rewardPoints = 0;
  for (const r of rows) {
    byStatus[r.status] += 1;
    rewardPoints += r.rewardPoints;
  }
  return { total: rows.length, byStatus, rewardPoints, truncated };
}

/** Counts and the first rows (masked) for the page. Null for anyone but BM/bbc. */
export async function getExportPreview(
  withUser: WithUser,
  userId: string,
  params: ExportParams,
): Promise<ExportPreview | null> {
  return withUser(userId, async (tx) => {
    if (!(await canExport(tx, userId))) return null;
    const all = await loadRows(tx, params);
    const truncated = all.length > EXPORT_MAX_ROWS;
    const rows = truncated ? all.slice(0, EXPORT_MAX_ROWS) : all;
    return { summary: summarize(rows, truncated), rows: rows.slice(0, EXPORT_PREVIEW_ROWS).map(mask) };
  });
}

export const EXPORT_HEADER = [
  "No",
  "ID referral",
  "Tanggal lead",
  "Produk",
  "Kategori produk",
  "Status",
  "Kode staf perujuk",
  "Perujuk",
  "Jabatan perujuk",
  "Kode staf pemroses",
  "Pemroses",
  "Verifikator",
  "Nama panggilan nasabah",
  "No. HP",
  "CIF",
  "No. rekening",
  "No. aplikasi",
  "Nominal",
  "Tanggal booked",
  "Tanggal terverifikasi",
  "Tanggal batal",
  "Alasan batal",
  "Kemungkinan duplikat",
  "Reward bersih (poin)",
] as const;

const dateTimeFmt = new Intl.DateTimeFormat("sv-SE", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: APP_TIMEZONE,
});

/** "YYYY-MM-DD HH:mm" in Jakarta: sortable and read as a date by spreadsheets. */
function jakartaDateTime(instant: Date | null): string | null {
  return instant ? dateTimeFmt.format(instant) : null;
}

function toCsvRow(r: ExportRow, index: number): CsvValue[] {
  return [
    index + 1,
    r.id,
    r.leadDate,
    r.productName,
    r.productCategory,
    r.status,
    r.referrerCode,
    r.referrerName,
    r.referrerPosition,
    r.processorCode,
    r.processorName,
    r.verifierName,
    r.customerNickname,
    r.phone,
    r.cif,
    r.accountNumber,
    r.applicationNumber,
    r.nominal === null ? null : Number(r.nominal),
    jakartaDateTime(r.bookedAt),
    jakartaDateTime(r.verifiedAt),
    jakartaDateTime(r.cancelledAt),
    r.cancelReason,
    r.possibleDuplicate,
    r.rewardPoints,
  ];
}

/**
 * The CSV file for the given period, and an audit_logs row for the download,
 * in one transaction. Null for anyone but an active BM or bbc.
 */
export async function buildReferralExport(
  withUser: WithUser,
  userId: string,
  params: ExportParams,
  options: { fullCustomerData: boolean },
): Promise<ExportFile | null> {
  return withUser(userId, async (tx) => {
    if (!(await canExport(tx, userId))) return null;
    const all = await loadRows(tx, params);
    const rows = all.slice(0, EXPORT_MAX_ROWS).map((r) => (options.fullCustomerData ? r : mask(r)));
    const fileName = exportFileName(params);
    await tx.insert(auditLogs).values({
      userId,
      action: "referral.export",
      entity: "referral",
      entityId: null,
      details: {
        period: params.period,
        basis: params.basis,
        from: params.range.start,
        until: params.range.end,
        status: params.status,
        rows: rows.length,
        fullCustomerData: options.fullCustomerData,
      },
    });
    return { fileName, csv: toCsv(EXPORT_HEADER, rows.map(toCsvRow)), rowCount: rows.length };
  });
}
