/**
 * Referral export (/ekspor, /api/ekspor/referral) against a real Postgres
 * database as the app role with RLS. Only branch_manager and bbc may export
 * (both see every referral); everyone else gets null on a direct call.
 * Customer numbers are masked unless full data is asked for, and every file
 * built is audit-logged.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "../helpers/test-db";
import { insertFixtures, R, U } from "../helpers/fixtures";
import { parseExportParams } from "@/domain/export";
import { canAccess, visibleNav } from "@/lib/auth/access";
import { buildReferralExport, EXPORT_HEADER, getExportPreview } from "@/server/referrals/export";

const TODAY = "2026-12-09";
const params = (raw: Parameters<typeof parseExportParams>[0]) => parseExportParams(raw, TODAY);
const DEC = params({ periode: "bulanan", tanggal: "2026-12-09" });

let t: TestDb;

beforeAll(async () => {
  t = await createTestDb();
  await insertFixtures(t.owner);
  // Fixed lead dates; R2 verified at 00:30 Jakarta on 1 Dec (still 30 Nov in UTC).
  await t.owner.query(
    `update referrals set lead_date = v.d::date
       from (values ($1::uuid, '2026-11-30'), ($2::uuid, '2026-12-02'), ($3::uuid, '2026-12-08'), ($4::uuid, '2025-12-31')) as v(id, d)
      where referrals.id = v.id`,
    [R.r1, R.r2, R.r3, R.r4],
  );
  await t.owner.query(
    `update referrals set status = 'TERVERIFIKASI', verified_at = '2026-11-30T17:30:00Z', cif = '9991234567' where id = $1`,
    [R.r2],
  );
}, 60_000);

afterAll(async () => {
  await t?.drop();
});

async function exportAudits(userId: string) {
  const { rows } = await t.owner.query<{ details: Record<string, unknown> }>(
    `select details from audit_logs where action = 'referral.export' and user_id = $1 order by created_at`,
    [userId],
  );
  return rows.map((r) => r.details);
}

describe("export access", () => {
  it("route and menu are for branch_manager and bbc only", () => {
    expect(canAccess("/ekspor", ["perujuk", "branch_manager"])).toBe(true);
    expect(canAccess("/ekspor", ["perujuk", "bbc"])).toBe(true);
    expect(canAccess("/ekspor", ["perujuk", "pemroses"])).toBe(false);
    expect(canAccess("/ekspor", ["perujuk", "pemroses", "verifikator"])).toBe(false);
    expect(visibleNav(["perujuk", "branch_manager"]).map((i) => i.href)).toContain("/ekspor");
    expect(visibleNav(["perujuk", "verifikator"]).map((i) => i.href)).not.toContain("/ekspor");
  });

  it.each([U.security1, U.teller1, U.csr1, U.bos, U.bftm, U.inactive])(
    "%s gets null from preview and download (direct call), and nothing is logged",
    async (id) => {
      expect(await getExportPreview(t.withUser, id, DEC)).toBeNull();
      expect(await buildReferralExport(t.withUser, id, DEC, { fullCustomerData: true })).toBeNull();
      expect(await exportAudits(id)).toEqual([]);
    },
  );
});

describe("export periods", () => {
  const ids = async (raw: Parameters<typeof parseExportParams>[0]) =>
    (await getExportPreview(t.withUser, U.bm, params(raw)))!.rows.map((r) => r.id);

  it("monthly by lead date", async () => {
    expect(await ids({ periode: "bulanan", tanggal: "2026-12-09" })).toEqual([R.r2, R.r3]);
    expect(await ids({ periode: "bulanan", tanggal: "2026-11-15" })).toEqual([R.r1]);
  });

  it("weekly by lead date (Monday–Sunday)", async () => {
    expect(await ids({ periode: "mingguan", tanggal: "2026-12-09" })).toEqual([R.r3]);
    expect(await ids({ periode: "mingguan", tanggal: "2026-12-06" })).toEqual([R.r1, R.r2]);
  });

  it("yearly by lead date", async () => {
    expect(await ids({ periode: "tahunan", tanggal: "2025-06-01" })).toEqual([R.r4]);
    expect(await ids({ periode: "tahunan", tanggal: "2026-06-01" })).toEqual([R.r1, R.r2, R.r3]);
  });

  it("by verification date uses the Jakarta calendar day", async () => {
    expect(await ids({ periode: "bulanan", tanggal: "2026-12-09", dasar: "verifikasi" })).toEqual([R.r2]);
    expect(await ids({ periode: "bulanan", tanggal: "2026-11-15", dasar: "verifikasi" })).toEqual([]);
  });

  it("status filter", async () => {
    expect(await ids({ periode: "tahunan", tanggal: "2026-06-01", status: "BOOKED" })).toEqual([R.r3]);
  });
});

describe("export content", () => {
  it.each([U.bm, U.bbc])("%s preview: counts, reward and masked numbers", async (viewer) => {
    const p = await getExportPreview(t.withUser, viewer, DEC);
    expect(p!.summary).toMatchObject({ total: 2, rewardPoints: 20, truncated: false });
    expect(p!.summary.byStatus).toMatchObject({ TERVERIFIKASI: 1, BOOKED: 1 });
    const r3 = p!.rows.find((r) => r.id === R.r3)!;
    expect(r3).toMatchObject({ accountNumber: "••••0003", phone: "••••0003", rewardPoints: 10, referrerName: "BOS" });
    expect(JSON.stringify(p)).not.toMatch(/0800-|999\d{4}/);
  });

  it("CSV is masked by default and the download is audit-logged", async () => {
    const file = await buildReferralExport(t.withUser, U.bm, DEC, { fullCustomerData: false });
    expect(file!.fileName).toBe("referral_bulanan_2026-12_lead.csv");
    expect(file!.rowCount).toBe(2);
    const lines = file!.csv.replace(/^﻿/, "").trimEnd().split("\r\n");
    expect(lines[0]).toBe(EXPORT_HEADER.join(","));
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain(R.r2);
    expect(lines[1]).toContain("2026-12-01 00:30"); // verified_at in Jakarta time
    expect(file!.csv).toContain("••••0003");
    expect(file!.csv).not.toMatch(/0800-|999\d{4}/);
    expect(await exportAudits(U.bm)).toEqual([
      {
        period: "bulanan",
        basis: "lead",
        from: "2026-12-01",
        until: "2026-12-31",
        status: null,
        rows: 2,
        fullCustomerData: false,
      },
    ]);
  });

  it("full customer data only when asked, and the audit log says so", async () => {
    const file = await buildReferralExport(t.withUser, U.bbc, DEC, { fullCustomerData: true });
    expect(file!.csv).toContain("9990000003");
    expect(file!.csv).toContain("0800-1111-0003");
    expect(file!.csv).toContain("9991234567");
    expect(await exportAudits(U.bbc)).toEqual([expect.objectContaining({ rows: 2, fullCustomerData: true })]);
  });
});
