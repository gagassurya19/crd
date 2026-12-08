/**
 * Referral export for reconciliation with head office: weekly, monthly or
 * yearly periods in Asia/Jakarta, and a CSV writer. Pure functions only.
 *
 * Weeks run Monday–Sunday. A period is chosen by any date inside it (the
 * "anchor"), so one date input works for all three period kinds.
 */
import { REFERRAL_STATUSES, type ReferralStatus } from "@/domain/referral";

export const EXPORT_PERIODS = ["mingguan", "bulanan", "tahunan"] as const;
export type ExportPeriod = (typeof EXPORT_PERIODS)[number];

/** Which date puts a referral in the period: lead date or verification date. */
export const EXPORT_BASES = ["lead", "verifikasi"] as const;
export type ExportBasis = (typeof EXPORT_BASES)[number];

/** Hard cap on rows per file; one branch stays far below it even for a year. */
export const EXPORT_MAX_ROWS = 10_000;

export interface ExportRange {
  /** First day, YYYY-MM-DD (inclusive). */
  start: string;
  /** Last day, YYYY-MM-DD (inclusive). */
  end: string;
  /** Day after the last day, YYYY-MM-DD (exclusive bound for queries). */
  endExclusive: string;
}

export interface ExportParams {
  period: ExportPeriod;
  basis: ExportBasis;
  /** Any date inside the wanted period, YYYY-MM-DD, never after today. */
  anchor: string;
  status: ReferralStatus | null;
  range: ExportRange;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function toUtc(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

function fromUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const ms = toUtc(value);
  return !Number.isNaN(ms) && fromUtc(ms) === value;
}

function addDays(date: string, days: number): string {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

function firstOfMonth(year: number, monthIndex: number): string {
  return fromUtc(Date.UTC(year, monthIndex, 1));
}

/** The week (Mon–Sun), month or year that contains `anchor`. */
export function exportRange(period: ExportPeriod, anchor: string): ExportRange {
  const [y, m] = anchor.split("-").map(Number) as [number, number, number];
  let start: string;
  let endExclusive: string;
  switch (period) {
    case "mingguan": {
      const weekday = new Date(toUtc(anchor)).getUTCDay(); // 0 = Sunday
      start = addDays(anchor, -((weekday + 6) % 7));
      endExclusive = addDays(start, 7);
      break;
    }
    case "bulanan":
      start = firstOfMonth(y, m - 1);
      endExclusive = firstOfMonth(y, m);
      break;
    case "tahunan":
      start = firstOfMonth(y, 0);
      endExclusive = firstOfMonth(y + 1, 0);
      break;
  }
  return { start, end: addDays(endExclusive, -1), endExclusive };
}

/** An anchor inside the period before (-1) or after (+1) the given range. */
export function shiftAnchor(period: ExportPeriod, range: ExportRange, step: -1 | 1): string {
  if (period === "mingguan") return addDays(range.start, 7 * step);
  const [y, m] = range.start.split("-").map(Number) as [number, number, number];
  return period === "bulanan" ? firstOfMonth(y, m - 1 + step) : firstOfMonth(y + step, 0);
}

function pick<T extends string>(options: readonly T[], value: unknown, fallback: T): T {
  return typeof value === "string" && (options as readonly string[]).includes(value) ? (value as T) : fallback;
}

/**
 * Read export options from URL params, leniently: anything invalid falls back
 * to the default (this month, by lead date, all statuses). Dates after `today`
 * are moved back to today, so a future period cannot be requested.
 */
export function parseExportParams(
  raw: { periode?: unknown; tanggal?: unknown; dasar?: unknown; status?: unknown },
  today: string,
): ExportParams {
  const period = pick(EXPORT_PERIODS, raw.periode, "bulanan");
  const basis = pick(EXPORT_BASES, raw.dasar, "lead");
  const anchor = isIsoDate(raw.tanggal) && raw.tanggal <= today ? raw.tanggal : today;
  const status = typeof raw.status === "string" && (REFERRAL_STATUSES as readonly string[]).includes(raw.status)
    ? (raw.status as ReferralStatus)
    : null;
  return { period, basis, anchor, status, range: exportRange(period, anchor) };
}

/** URL params that reproduce the given options (inverse of parseExportParams). */
export function exportSearchParams(p: Pick<ExportParams, "period" | "basis" | "anchor" | "status">): URLSearchParams {
  const qs = new URLSearchParams({ periode: p.period, tanggal: p.anchor, dasar: p.basis });
  if (p.status) qs.set("status", p.status);
  return qs;
}

/** Download file name, e.g. referral_bulanan_2026-12_lead.csv. */
export function exportFileName(p: Pick<ExportParams, "period" | "basis" | "range" | "status">): string {
  const span =
    p.period === "mingguan"
      ? `${p.range.start}_sd_${p.range.end}`
      : p.period === "bulanan"
        ? p.range.start.slice(0, 7)
        : p.range.start.slice(0, 4);
  const status = p.status ? `_${p.status.toLowerCase()}` : "";
  return `referral_${p.period}_${span}_${p.basis}${status}.csv`;
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

export type CsvValue = string | number | boolean | null | undefined;

/**
 * One CSV field (RFC 4180). Text that a spreadsheet would run as a formula
 * (starting with = + - @ tab or CR) gets a leading apostrophe, so typed data
 * cannot become a formula when the file is opened (CSV injection). Numbers
 * are written as-is.
 */
export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) || text !== text.trim() ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Whole CSV document: UTF-8 byte order mark (so Excel reads Indonesian text
 * correctly), header row, then data rows, CRLF line ends.
 */
export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  const lines = [header, ...rows].map((r) => r.map(csvCell).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}
