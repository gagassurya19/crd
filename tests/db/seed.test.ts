/**
 * T05: seed loads the dummy data and every edge case from docs/TECH_SPEC.md.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runSeed } from "../../scripts/seed";
import { businessDaysBetween } from "@/lib/dates";
import { createTestDb, type TestDb } from "../helpers/test-db";

// Fixed "now" (a Monday) so business-day SLA checks are deterministic.
const NOW = new Date("2026-12-07T03:00:00Z");
let t: TestDb;

beforeAll(async () => {
  t = await createTestDb();
  await runSeed(t.ownerUrl, { password: "seed-password-123", now: NOW });
}, 120_000);

afterAll(async () => {
  await t?.drop();
});

const q = async <T extends Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await t.owner.query<T>(sql, params)).rows;

describe("seed volume", () => {
  it("creates 23 users with the spec's position counts and branchx.test emails", async () => {
    const rows = await q<{ position_code: string; n: number }>(
      `select position_code, count(*)::int n from users group by position_code`,
    );
    expect(Object.fromEntries(rows.map((r) => [r.position_code, r.n]))).toEqual({
      BM: 1, BOS: 1, BBC: 1, BFTM: 1, BFTS: 1, PLA1: 1, CSR: 2, CSA: 1, TELLER: 3, SECURITY: 5, OB: 4, DRIVER: 2,
    });
    const bad = await q(`select email from users where email not like '%@branchx.test'`);
    expect(bad).toEqual([]);
    const names = (await q<{ name: string }>(`select name from users order by name`)).map((r) => r.name);
    expect(names).toContain("Teller 2");
  });

  it("gives every user a password credential", async () => {
    const rows = await q<{ n: number }>(
      `select count(*)::int n from auth_accounts where provider_id = 'credential' and password is not null`,
    );
    expect(rows[0]!.n).toBe(23);
  });

  it("creates 8 products, each with a POIN 10, 50:50 rule and 3-month retention", async () => {
    const rows = await q<{ name: string; type: string; value: string; rs: string; ps: string; retention_months: number }>(
      `select p.name, r.type, r.value, r.referrer_share rs, r.processor_share ps, p.retention_months
       from products p join reward_rules r on r.product_id = p.id`,
    );
    expect(rows).toHaveLength(8);
    for (const r of rows) {
      expect([r.type, Number(r.value), Number(r.rs), Number(r.ps), r.retention_months]).toEqual(["POIN", 10, 50, 50, 3]);
    }
  });

  it("creates 176 referrals with the spec's status counts, within the last 3 months", async () => {
    const rows = await q<{ status: string; n: number }>(`select status, count(*)::int n from referrals group by status`);
    expect(Object.fromEntries(rows.map((r) => [r.status, r.n]))).toEqual({
      LEAD: 30, DIPROSES: 20, BOOKED: 20, REVISI: 10, TERVERIFIKASI: 81, BATAL: 15,
    });
    const old = await q(`select id from referrals where lead_date < ($1::date - interval '3 months')`, ["2026-12-07"]);
    expect(old).toEqual([]);
  });

  it("uses only obviously fake identifiers (0800 phones, 999 accounts and CIF)", async () => {
    const bad = await q(
      `select id from referrals
       where customer_phone_normalized not like '0800%'
          or (account_number is not null and account_number not like '999%')
          or (cif is not null and cif not like '999%')`,
    );
    expect(bad).toEqual([]);
  });

  it("writes a status log and audit log row for every transition", async () => {
    const mismatch = await q(
      `select r.id from referrals r
       left join referral_status_logs l on l.referral_id = r.id
       group by r.id, r.status
       having (array_agg(l.to_status order by l.created_at desc))[1] <> r.status`,
    );
    expect(mismatch).toEqual([]);
    const counts = await q<{ logs: number; audits: number }>(
      `select (select count(*)::int from referral_status_logs) logs,
              (select count(*)::int from audit_logs where action ~ '^referral\.T[1-9]$') audits`,
    );
    expect(counts[0]!.logs).toBe(counts[0]!.audits);
  });

  it("never assigns a verifier who is the referrer or processor", async () => {
    const bad = await q(`select id from referrals where verifier_id in (referrer_id, processor_id)`);
    expect(bad).toEqual([]);
  });
});

describe("edge cases", () => {
  it("1: a duplicate pair with an open dispute", async () => {
    const rows = await q<{ claimant: string; referrer: string }>(
      `select c.name claimant, u.name referrer from disputes d
       join referrals r on r.id = d.referral_id
       join users c on c.id = d.claimant_id join users u on u.id = r.referrer_id
       where d.status = 'TERBUKA' and r.status <> 'BATAL'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.claimant).not.toBe(rows[0]!.referrer);
  });

  it("1b: a BOOKED referral flagged as possible duplicate whose CIF matches another referral", async () => {
    const rows = await q(
      `select a.id from referrals a join referrals b on b.cif = a.cif and b.id <> a.id
       where a.possible_duplicate and a.status = 'BOOKED'`,
    );
    expect(rows).toHaveLength(1);
  });

  it("2: a verified referral where referrer = processor gets one 100% ledger row", async () => {
    const rows = await q<{ n: number; share: string; amount: string }>(
      `select count(l.*)::int n, max(l.share_percent) share, max(l.amount) amount
       from referrals r join reward_ledger l on l.referral_id = r.id
       where r.referrer_id = r.processor_id and r.status = 'TERVERIFIKASI' and l.entry_type = 'HAK'
       group by r.id`,
    );
    expect(rows).toEqual([{ n: 1, share: "100.00", amount: "10.00" }]);
  });

  it("3: two Security referrals recorded by a CSR on their behalf", async () => {
    const rows = await q(
      `select r.id from referrals r
       join users ref on ref.id = r.referrer_id join users cr on cr.id = r.created_by
       where ref.position_code = 'SECURITY' and cr.position_code = 'CSR'`,
    );
    expect(rows).toHaveLength(2);
  });

  it("4: BOS as referrer with CSR as processor is verified by the Branch Manager", async () => {
    const rows = await q<{ verifier: string }>(
      `select v.position_code verifier from referrals r
       join users ref on ref.id = r.referrer_id join users p on p.id = r.processor_id
       join users v on v.id = r.verifier_id
       where ref.position_code = 'BOS' and p.position_code = 'CSR'`,
    );
    expect(rows).toEqual([{ verifier: "BM" }]);
  });

  it("5: a verified-then-cancelled referral within retention has clawback rows", async () => {
    const rows = await q<{ hak: string; claw: string }>(
      `select sum(l.amount) filter (where entry_type = 'HAK') hak,
              sum(l.amount) filter (where entry_type = 'CLAWBACK') claw
       from referrals r join reward_ledger l on l.referral_id = r.id
       where r.status = 'BATAL' and r.verified_at is not null
       group by r.id`,
    );
    expect(rows).toHaveLength(1);
    expect(Number(rows[0]!.hak)).toBe(10);
    expect(Number(rows[0]!.claw)).toBe(-10);
    const logs = await q(
      `select l.id from referral_status_logs l join referrals r on r.id = l.referral_id
       where l.transition = 'T9' and r.status = 'BATAL'`,
    );
    expect(logs).toHaveLength(1);
  });

  it("6: exactly three BOOKED referrals are past the 3-business-day SLA", async () => {
    const rows = await q<{ booked_at: Date }>(`select booked_at from referrals where status = 'BOOKED'`);
    const overdue = rows.filter((r) => businessDaysBetween(r.booked_at, NOW) > 3);
    expect(overdue).toHaveLength(3);
  });

  it("7: decided disputes (kept and moved) with consistent referrer and audit", async () => {
    const rows = await q<{ status: string; referrer: string; claimant: string }>(
      `select d.status, r.referrer_id referrer, d.claimant_id claimant from disputes d
       join referrals r on r.id = d.referral_id where d.status <> 'TERBUKA' order by d.status::text`,
    );
    expect(rows.map((r) => r.status)).toEqual(["DIPINDAH_KE_PENGAJU", "TETAP_PERUJUK_PERTAMA"]);
    expect(rows[0]!.referrer).toBe(rows[0]!.claimant);
    expect(rows[1]!.referrer).not.toBe(rows[1]!.claimant);
    const moves = await q(`select id from audit_logs where action = 'referral.referrer_change'`);
    expect(moves).toHaveLength(1);
  });

  it("gives every staff member at least one referral as referrer or processor", async () => {
    const idle = await q<{ email: string }>(
      `select u.email from users u where u.position_code not in ('BOS')
       and not exists (select 1 from referrals r where u.id in (r.referrer_id, r.processor_id))`,
    );
    expect(idle).toEqual([]);
  });

  it("8: every league has members in the current month", async () => {
    const rows = await q<{ pts: string }>(
      `select sum(amount) pts from reward_ledger where period = '2026-12-01' group by user_id`,
    );
    const pts = rows.map((r) => Number(r.pts));
    expect(pts.some((p) => p >= 100)).toBe(true);
    expect(pts.some((p) => p >= 50 && p < 100)).toBe(true);
    expect(pts.some((p) => p >= 20 && p < 50)).toBe(true);
    expect(pts.some((p) => p > 0 && p < 20)).toBe(true);
  });
});
