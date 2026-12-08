import { describe, expect, it } from "vitest";
import {
  csvCell,
  exportFileName,
  exportRange,
  exportSearchParams,
  isIsoDate,
  parseExportParams,
  shiftAnchor,
  toCsv,
} from "@/domain/export";

describe("exportRange", () => {
  it("weekly: Monday to Sunday around the anchor", () => {
    // 2026-12-09 is a Wednesday.
    expect(exportRange("mingguan", "2026-12-09")).toEqual({
      start: "2026-12-07",
      end: "2026-12-13",
      endExclusive: "2026-12-14",
    });
  });

  it("weekly: Monday and Sunday anchors stay in their own week", () => {
    expect(exportRange("mingguan", "2026-12-07").start).toBe("2026-12-07");
    expect(exportRange("mingguan", "2026-12-13").start).toBe("2026-12-07");
  });

  it("weekly: a week can cross a month and a year", () => {
    // 2027-01-01 is a Friday.
    expect(exportRange("mingguan", "2027-01-01")).toEqual({
      start: "2026-12-28",
      end: "2027-01-03",
      endExclusive: "2027-01-04",
    });
  });

  it("monthly: first to last day, including February in a leap year", () => {
    expect(exportRange("bulanan", "2026-12-09")).toEqual({
      start: "2026-12-01",
      end: "2026-12-31",
      endExclusive: "2027-01-01",
    });
    expect(exportRange("bulanan", "2028-02-10").end).toBe("2028-02-29");
  });

  it("yearly: 1 January to 31 December", () => {
    expect(exportRange("tahunan", "2026-06-15")).toEqual({
      start: "2026-01-01",
      end: "2026-12-31",
      endExclusive: "2027-01-01",
    });
  });
});

describe("shiftAnchor", () => {
  it("moves one week, month or year", () => {
    expect(shiftAnchor("mingguan", exportRange("mingguan", "2026-12-09"), -1)).toBe("2026-11-30");
    expect(shiftAnchor("mingguan", exportRange("mingguan", "2026-12-09"), 1)).toBe("2026-12-14");
    expect(shiftAnchor("bulanan", exportRange("bulanan", "2026-01-20"), -1)).toBe("2025-12-01");
    expect(shiftAnchor("bulanan", exportRange("bulanan", "2026-12-20"), 1)).toBe("2027-01-01");
    expect(shiftAnchor("tahunan", exportRange("tahunan", "2026-12-20"), -1)).toBe("2025-01-01");
  });
});

describe("parseExportParams", () => {
  const today = "2026-12-09";

  it("defaults to this month, by lead date, all statuses", () => {
    const p = parseExportParams({}, today);
    expect(p).toMatchObject({ period: "bulanan", basis: "lead", anchor: today, status: null });
    expect(p.range.start).toBe("2026-12-01");
  });

  it("reads valid values", () => {
    const p = parseExportParams({ periode: "mingguan", tanggal: "2026-11-04", dasar: "verifikasi", status: "TERVERIFIKASI" }, today);
    expect(p).toMatchObject({ period: "mingguan", basis: "verifikasi", anchor: "2026-11-04", status: "TERVERIFIKASI" });
    expect(p.range).toMatchObject({ start: "2026-11-02", end: "2026-11-08" });
  });

  it("ignores invalid values", () => {
    const p = parseExportParams({ periode: "harian", tanggal: "2026-02-30", dasar: "x", status: "lead" }, today);
    expect(p).toMatchObject({ period: "bulanan", basis: "lead", anchor: today, status: null });
    expect(parseExportParams({ tanggal: "9/12/2026" }, today).anchor).toBe(today);
    expect(parseExportParams({ tanggal: ["2026-01-01"] }, today).anchor).toBe(today);
  });

  it("does not allow a date after today", () => {
    expect(parseExportParams({ tanggal: "2026-12-10" }, today).anchor).toBe(today);
    expect(parseExportParams({ tanggal: "2027-01-01", periode: "tahunan" }, today).range.start).toBe("2026-01-01");
  });

  it("round-trips through exportSearchParams", () => {
    const p = parseExportParams({ periode: "tahunan", tanggal: "2025-03-01", dasar: "verifikasi", status: "BATAL" }, today);
    const qs = exportSearchParams(p);
    expect(parseExportParams(Object.fromEntries(qs), today)).toEqual(p);
    expect(exportSearchParams({ ...p, status: null }).has("status")).toBe(false);
  });
});

describe("isIsoDate", () => {
  it("accepts real calendar dates only", () => {
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2026-13-01")).toBe(false);
    expect(isIsoDate(20261209)).toBe(false);
  });
});

describe("exportFileName", () => {
  it("names the period, basis and status", () => {
    const today = "2026-12-09";
    expect(exportFileName(parseExportParams({ periode: "bulanan" }, today))).toBe("referral_bulanan_2026-12_lead.csv");
    expect(exportFileName(parseExportParams({ periode: "mingguan", dasar: "verifikasi" }, today))).toBe(
      "referral_mingguan_2026-12-07_sd_2026-12-13_verifikasi.csv",
    );
    expect(exportFileName(parseExportParams({ periode: "tahunan", status: "TERVERIFIKASI" }, today))).toBe(
      "referral_tahunan_2026_lead_terverifikasi.csv",
    );
  });
});

describe("CSV", () => {
  it("quotes commas, quotes, line breaks and edge spaces", () => {
    expect(csvCell("Tabungan")).toBe("Tabungan");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('kata "kunci"')).toBe('"kata ""kunci"""');
    expect(csvCell("baris\nbaru")).toBe('"baris\nbaru"');
    expect(csvCell(" spasi")).toBe('" spasi"');
  });

  it("writes empty, boolean and number values", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(true)).toBe("Ya");
    expect(csvCell(false)).toBe("Tidak");
    expect(csvCell(-5)).toBe("-5");
    expect(csvCell(1500000)).toBe("1500000");
    expect(csvCell(Number.NaN)).toBe("");
  });

  it("neutralises text that a spreadsheet would run as a formula", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("+62800")).toBe("'+62800");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\tx")).toBe("'\tx");
  });

  it("builds a document with BOM, header and CRLF lines", () => {
    expect(toCsv(["No", "Nama"], [[1, "Andi"], [2, "B, C"]])).toBe('﻿No,Nama\r\n1,Andi\r\n2,"B, C"\r\n');
  });
});
