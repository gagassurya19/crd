/**
 * Dummy seed data (T05), following docs/TECH_SPEC.md "Data seed".
 *
 * - 23 staff named by position ("Teller 2"), emails *@branchx.test, all with
 *   the password from SEED_PASSWORD.
 * - 8 products, each with a POIN 10 rule, 50:50 split, 3-month retention.
 * - 140 referrals over the last 3 months: 30 LEAD, 20 DIPROSES, 20 BOOKED,
 *   10 REVISI, 45 TERVERIFIKASI, 15 BATAL, with consistent status logs,
 *   verifications, reward ledger rows and audit logs. Referrers, processors,
 *   products, customers and reasons vary so every account has data to show.
 * - 36 more referrals verified this month so every league (Perunggu, Perak,
 *   Emas, Berlian) has members on the leaderboard.
 * - Three disputes: one open, one kept with the first referrer, one moved to
 *   the claimant. Credentials per account: docs/AKUN_SEED.md.
 * - Every edge case listed in the spec (see EDGE below).
 *
 * No real data: phone numbers start with 0800, CIF and account numbers with 999.
 * Runs as the owner role (seed is allowed to bypass withUser), only against a
 * local database, and REPLACES all users, products and business data.
 *
 * Usage: npm run db:seed
 */
import { randomUUID } from "node:crypto";
import pg from "pg";
import { hashPassword } from "better-auth/crypto";
import { addMonths, jakartaDate, periodOf, subtractBusinessDays } from "../src/lib/dates.ts";

process.loadEnvFile?.(".env");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// ---------------------------------------------------------------------------
// Staff
// ---------------------------------------------------------------------------

const STAFF: ReadonlyArray<{ position: string; slug: string; label: string; count: number; organik: boolean }> = [
  { position: "BM", slug: "bm", label: "Branch Manager", count: 1, organik: true },
  { position: "BOS", slug: "bos", label: "BOS", count: 1, organik: true },
  { position: "BBC", slug: "bbc", label: "BBC", count: 1, organik: true },
  { position: "BFTM", slug: "bftm", label: "BFTM", count: 1, organik: true },
  { position: "BFTS", slug: "bfts", label: "BFTS", count: 1, organik: true },
  { position: "PLA1", slug: "pla1", label: "PLA 1", count: 1, organik: true },
  { position: "CSR", slug: "csr", label: "CSR", count: 2, organik: true },
  { position: "CSA", slug: "csa", label: "CSA", count: 1, organik: true },
  { position: "TELLER", slug: "teller", label: "Teller", count: 3, organik: true },
  { position: "SECURITY", slug: "security", label: "Security", count: 5, organik: false },
  { position: "OB", slug: "ob", label: "OB", count: 4, organik: false },
  { position: "DRIVER", slug: "driver", label: "Driver", count: 2, organik: false },
];

interface SeedUser {
  id: string;
  staffCode: string;
  name: string;
  email: string;
  position: string;
  organik: boolean;
}

function buildUsers(): SeedUser[] {
  const users: SeedUser[] = [];
  let n = 1;
  for (const s of STAFF) {
    for (let i = 1; i <= s.count; i += 1) {
      const key = s.count === 1 ? s.slug : `${s.slug}${i}`;
      users.push({
        id: `seed-${key}`,
        staffCode: `KCP-${String(n).padStart(3, "0")}`,
        name: s.count === 1 ? s.label : `${s.label} ${i}`,
        email: `${key}@branchx.test`,
        position: s.position,
        organik: s.organik,
      });
      n += 1;
    }
  }
  return users;
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

const PRODUCTS: ReadonlyArray<{ name: string; category: string }> = [
  { name: "Tabungan", category: "Dana" },
  { name: "Giro", category: "Dana" },
  { name: "Deposito", category: "Dana" },
  { name: "Livin'", category: "Digital" },
  { name: "Livin' Merchant", category: "Merchant" },
  { name: "EDC Merchant", category: "Merchant" },
  { name: "Kartu Kredit", category: "Kredit" },
  { name: "KSM", category: "Kredit" },
];

const POINTS = 10;
const REFERRER_SHARE = 50;
const PROCESSOR_SHARE = 50;
const RETENTION_MONTHS = 3;

// ---------------------------------------------------------------------------
// Referral plan
// ---------------------------------------------------------------------------

type Status = "LEAD" | "DIPROSES" | "BOOKED" | "REVISI" | "TERVERIFIKASI" | "BATAL";

interface Plan {
  status: Status;
  referrer: string; // user key, e.g. "teller1"
  processor: string;
  createdBy?: string;
  product: number;
  /** LEAD/DIPROSES/BATAL(T4): days since lead. TERVERIFIKASI: days since verification. */
  daysAgo?: number;
  /** BOOKED: business days since booking. */
  bookedBizDaysAgo?: number;
  /** TERVERIFIKASI: one REVISI round before approval. */
  revisedOnce?: boolean;
  /** BATAL: which state it was cancelled from. */
  cancelFrom?: "LEAD" | "DIPROSES" | "TERVERIFIKASI";
  /** BATAL from TERVERIFIKASI: days since verification and since cancellation. */
  verifiedDaysAgo?: number;
  cancelledDaysAgo?: number;
  /** Fixed CIF (used to build the possible-duplicate pair). */
  cif?: string;
  /** CIF entered at booking that matches another referral's CIF. */
  bookingCif?: string;
  /** TERVERIFIKASI in the current month: slot i of n, spread from month start to now. */
  monthSlot?: [number, number];
  /** Referrer before a dispute moved the referral to plan.referrer. */
  originalReferrer?: string;
  edge?: string;
}

export const EDGE = {
  DISPUTE: "1-dispute",
  SAME_PERSON: "2-referrer-is-processor",
  ON_BEHALF_A: "3-security-by-csr-a",
  ON_BEHALF_B: "3-security-by-csr-b",
  REROUTED: "4-bos-referrer-verifier-bm",
  CLAWBACK: "5-clawback",
  OVERDUE: "6-overdue-sla",
  POSSIBLE_DUP_ORIGINAL: "1b-possible-duplicate-original",
  POSSIBLE_DUP: "1b-possible-duplicate",
  DISPUTE_KEPT: "7-dispute-kept",
  DISPUTE_MOVED: "7-dispute-moved",
} as const;

const SHARED_CIF = "9991000001";

const EDGE_PLANS: Plan[] = [
  { edge: EDGE.DISPUTE, status: "LEAD", referrer: "driver1", processor: "csa", product: 0, daysAgo: 6 },
  { edge: EDGE.SAME_PERSON, status: "TERVERIFIKASI", referrer: "teller1", processor: "teller1", product: 0, daysAgo: 12 },
  { edge: EDGE.ON_BEHALF_A, status: "LEAD", referrer: "security1", processor: "csr1", createdBy: "csr1", product: 3, daysAgo: 3 },
  { edge: EDGE.ON_BEHALF_B, status: "DIPROSES", referrer: "security2", processor: "csr1", createdBy: "csr1", product: 0, daysAgo: 4 },
  { edge: EDGE.REROUTED, status: "BOOKED", referrer: "bos", processor: "csr2", product: 2, bookedBizDaysAgo: 1 },
  {
    edge: EDGE.CLAWBACK, status: "BATAL", cancelFrom: "TERVERIFIKASI", referrer: "ob1", processor: "teller2",
    product: 1, verifiedDaysAgo: 40, cancelledDaysAgo: 10,
  },
  { edge: EDGE.OVERDUE, status: "BOOKED", referrer: "security4", processor: "teller3", product: 0, bookedBizDaysAgo: 5 },
  { edge: EDGE.OVERDUE, status: "BOOKED", referrer: "ob3", processor: "csa", product: 3, bookedBizDaysAgo: 6 },
  { edge: EDGE.OVERDUE, status: "BOOKED", referrer: "driver2", processor: "bfts", product: 6, bookedBizDaysAgo: 8 },
  { edge: EDGE.POSSIBLE_DUP_ORIGINAL, status: "TERVERIFIKASI", referrer: "bm", processor: "pla1", product: 4, daysAgo: 30, cif: SHARED_CIF },
  { edge: EDGE.POSSIBLE_DUP, status: "BOOKED", referrer: "security3", processor: "teller3", product: 4, bookedBizDaysAgo: 0, bookingCif: SHARED_CIF },
  { edge: EDGE.DISPUTE_KEPT, status: "LEAD", referrer: "security5", processor: "csr2", product: 3, daysAgo: 20 },
  {
    edge: EDGE.DISPUTE_MOVED, status: "DIPROSES", referrer: "ob4", originalReferrer: "teller2", processor: "teller1",
    product: 0, daysAgo: 18,
  },
];

const TARGET: Record<Status, number> = { LEAD: 30, DIPROSES: 20, BOOKED: 20, REVISI: 10, TERVERIFIKASI: 45, BATAL: 15 };

const REFERRERS = [
  "security1", "security2", "security3", "security4", "security5", "ob1", "ob2", "ob3", "ob4",
  "driver1", "driver2", "teller1", "teller2", "teller3", "csr1", "csr2", "csa", "bfts", "pla1", "bftm", "bm", "bbc",
];
// Prime length (23) with step 5 vs REFERRERS step 7: pairs and products spread out.
const PROCESSORS = ["csr1", "csr2", "csa", "teller1", "teller2", "teller3", "bfts", "pla1", "bftm"];

/**
 * Extra referrals verified this month so the leaderboard shows every league
 * (Perunggu 0, Perak 20, Emas 50, Berlian 100 points; 5 points per side).
 */
const LEAGUE_GROUPS: ReadonlyArray<{ referrer: string; processor: string; count: number; product: number }> = [
  { referrer: "security1", processor: "csr2", count: 21, product: 0 }, // Berlian (>= 105)
  { referrer: "ob2", processor: "teller1", count: 11, product: 3 }, // Emas (>= 55)
  { referrer: "driver1", processor: "bfts", count: 4, product: 6 }, // Perak (>= 20)
];

function buildLeaguePlans(): Plan[] {
  const total = LEAGUE_GROUPS.reduce((n, g) => n + g.count, 0);
  const plans: Plan[] = [];
  for (const g of LEAGUE_GROUPS) {
    for (let i = 0; i < g.count; i += 1) {
      plans.push({
        status: "TERVERIFIKASI", referrer: g.referrer, processor: g.processor,
        product: (g.product + i) % PRODUCTS.length, monthSlot: [plans.length, total],
      });
    }
  }
  return plans;
}

function buildPlans(): Plan[] {
  const plans = [...EDGE_PLANS];
  let k = 0;
  for (const status of Object.keys(TARGET) as Status[]) {
    const have = plans.filter((p) => p.status === status).length;
    for (let i = 0; i < TARGET[status] - have; i += 1) {
      k += 1;
      let processor = PROCESSORS[(k * 5) % PROCESSORS.length]!;
      let referrer = REFERRERS[(k * 7) % REFERRERS.length]!;
      // Keep "referrer = processor" to the single edge case.
      if (referrer === processor) referrer = REFERRERS[(k * 7 + 1) % REFERRERS.length]!;
      if (referrer === processor) processor = PROCESSORS[(k + 1) % PROCESSORS.length]!;
      const plan: Plan = { status, referrer, processor, product: (k * 3 + Math.floor(k / 8)) % PRODUCTS.length };
      if (status === "LEAD") plan.daysAgo = 1 + ((k * 5) % 80);
      if (status === "DIPROSES") plan.daysAgo = 2 + ((k * 3) % 40);
      if (status === "BOOKED") plan.bookedBizDaysAgo = k % 3; // within SLA (<= 3 business days)
      if (status === "TERVERIFIKASI") {
        plan.daysAgo = 3 + ((k * 6) % 82);
        plan.revisedOnce = i % 4 === 0;
      }
      if (status === "BATAL") {
        plan.cancelFrom = i % 2 === 0 ? "LEAD" : "DIPROSES";
        plan.daysAgo = 8 + ((k * 9) % 70);
      }
      plans.push(plan);
    }
  }
  return [...plans, ...buildLeaguePlans()];
}

const NICKNAMES = ["Pak", "Bu", "Mas", "Mbak", "Kak", "Bang", "Om", "Tante"];
const REVISI_REASONS = [
  "Foto bukti pembukaan rekening tidak terbaca.",
  "Nomor rekening di bukti tidak sesuai.",
  "Bukti belum memuat tanggal pembukaan.",
  "CIF di data berbeda dengan bukti.",
  "Produk di bukti tidak sama dengan produk referral.",
];
const LEAD_NOTES = [
  "Nasabah minta dihubungi siang hari.",
  "Datang bersama keluarga, tertarik buka untuk anak.",
  "Pemilik usaha warung, tanya biaya admin.",
  "Sudah punya rekening, mau tambah produk.",
  null,
  null,
];
const CANCEL_REASONS = [
  "Nasabah tidak jadi membuka produk.",
  "Nasabah memilih bank lain.",
  "Dokumen nasabah tidak lengkap.",
  "Nasabah tidak bisa dihubungi.",
];

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

interface Event {
  transition: string;
  from: Status | null;
  to: Status;
  by: string;
  at: Date;
  reason?: string;
}

async function insertRows(client: pg.PoolClient, table: string, rows: Row[]): Promise<void> {
  if (rows.length === 0) return;
  const columns = Object.keys(rows[0]!);
  const values: unknown[] = [];
  const tuples = rows.map((row) => {
    const placeholders = columns.map((c) => {
      values.push(row[c] ?? null);
      return `$${values.length}`;
    });
    return `(${placeholders.join(", ")})`;
  });
  await client.query(
    `INSERT INTO ${table} (${columns.map((c) => `"${c}"`).join(", ")}) VALUES ${tuples.join(", ")}`,
    values,
  );
}

function assertLocal(url: string): void {
  const host = new URL(url).hostname;
  // A remote host (the Supabase project) must be named exactly in
  // SEED_ALLOWED_HOST: an opt-in, so a stray URL is never seeded by accident.
  const allowed = process.env.SEED_ALLOWED_HOST;
  if (!["localhost", "127.0.0.1", "::1"].includes(host) && host !== allowed) {
    throw new Error(`Refusing to seed non-local database host "${host}"`);
  }
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed with NODE_ENV=production");
}

export interface SeedOptions {
  password: string;
  now?: Date;
}

export async function runSeed(ownerUrl: string, { password, now = new Date() }: SeedOptions): Promise<void> {
  assertLocal(ownerUrl);
  if (password.length < 8) throw new Error("SEED_PASSWORD must be at least 8 characters");

  const pool = new pg.Pool({ connectionString: ownerUrl });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      TRUNCATE audit_logs, reward_ledger, reward_rules, claim_items, claims, disputes, verifications,
               referral_status_logs, referral_attachments, referrals, products,
               auth_sessions, auth_accounts, auth_verifications, users`);

    // Users + credentials ---------------------------------------------------
    const users = buildUsers();
    const byKey = new Map(users.map((u) => [u.id.replace(/^seed-/, ""), u]));
    const user = (key: string): SeedUser => {
      const u = byKey.get(key);
      if (!u) throw new Error(`Unknown seed user ${key}`);
      return u;
    };
    await insertRows(client, "users", users.map((u) => ({
      id: u.id,
      staff_code: u.staffCode,
      name: u.name,
      email: u.email,
      email_verified: true,
      position_code: u.position,
      employment_status: u.organik ? "ORGANIK" : "NON_ORGANIK",
    })));
    const hash = await hashPassword(password);
    await insertRows(client, "auth_accounts", users.map((u) => ({
      id: `acc-${u.id}`,
      account_id: u.id,
      provider_id: "credential",
      user_id: u.id,
      password: hash,
    })));

    // Products + rules --------------------------------------------------------
    const productIds: string[] = [];
    for (const p of PRODUCTS) {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO products (name, category, retention_months) VALUES ($1, $2, $3) RETURNING id`,
        [p.name, p.category, RETENTION_MONTHS],
      );
      productIds.push(rows[0]!.id);
    }
    const ruleEffective = periodOf(new Date(now.getTime() - 120 * DAY));
    const ruleIds: string[] = [];
    for (const productId of productIds) {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO reward_rules (product_id, type, value, referrer_share, processor_share, effective_from, created_by)
         VALUES ($1, 'POIN', $2, $3, $4, $5, $6) RETURNING id`,
        [productId, POINTS, REFERRER_SHARE, PROCESSOR_SHARE, ruleEffective, user("bbc").id],
      );
      ruleIds.push(rows[0]!.id);
    }

    // Verifier routing from config tables -----------------------------------
    const routing = new Map(
      (await client.query<{ p: string; v: string }>(
        `SELECT processor_position_code AS p, verifier_position_code AS v FROM verifier_routing`,
      )).rows.map((r) => [r.p, r.v]),
    );
    const fallbacks = (await client.query<{ position_code: string }>(
      `SELECT position_code FROM verifier_fallbacks ORDER BY priority`,
    )).rows.map((r) => r.position_code);

    const resolveVerifier = (referrer: SeedUser, processor: SeedUser): SeedUser => {
      const preferred = routing.get(processor.position);
      const order = preferred ? [preferred, ...fallbacks] : fallbacks;
      for (const position of order) {
        const pick = users.find((u) => u.position === position && u.id !== referrer.id && u.id !== processor.id);
        if (pick) return pick;
      }
      throw new Error("No eligible verifier");
    };

    // Referrals ---------------------------------------------------------------
    const plans = buildPlans();
    const referralRows: Row[] = [];
    const logRows: Row[] = [];
    const auditRows: Row[] = [];
    const verificationRows: Row[] = [];
    const ledgerRows: Row[] = [];
    const idByEdge = new Map<string, string>();

    plans.forEach((plan, index) => {
      const n = index + 1;
      const id = randomUUID();
      if (plan.edge && !idByEdge.has(plan.edge)) idByEdge.set(plan.edge, id);

      const referrer = user(plan.referrer);
      const processor = user(plan.processor);
      const creator = user(plan.createdBy ?? plan.originalReferrer ?? plan.referrer);
      const verifier = resolveVerifier(referrer, processor);
      const productIdx = plan.product;

      const phoneDigits = `0800${String(10000000 + n)}`;
      const phone = `${phoneDigits.slice(0, 4)}-${phoneDigits.slice(4, 8)}-${phoneDigits.slice(8)}`;
      const cif = plan.cif ?? (n % 3 === 0 ? `999${String(2000000 + n)}` : null);
      const customerKey = cif ?? phoneDigits;

      const events: Event[] = [];
      let lead: Date;
      let bookedAt: Date | null = null;
      let verifiedAt: Date | null = null;
      let cancelledAt: Date | null = null;
      let cancelReason: string | null = null;
      let hasVerifier = false;

      const push = (e: Event) => events.push(e);
      const book = (at: Date) => {
        push({ transition: "T5", from: "DIPROSES", to: "BOOKED", by: processor.id, at });
        bookedAt = at;
        hasVerifier = true;
      };

      switch (plan.status) {
        case "LEAD":
          lead = new Date(now.getTime() - plan.daysAgo! * DAY);
          break;
        case "DIPROSES":
          lead = new Date(now.getTime() - plan.daysAgo! * DAY);
          push({ transition: "T2", from: "LEAD", to: "DIPROSES", by: processor.id, at: new Date(lead.getTime() + DAY) });
          break;
        case "BOOKED": {
          const at = new Date(subtractBusinessDays(now, plan.bookedBizDaysAgo!).getTime() - HOUR);
          lead = new Date(at.getTime() - 3 * DAY);
          push({ transition: "T2", from: "LEAD", to: "DIPROSES", by: processor.id, at: new Date(at.getTime() - 2 * DAY) });
          book(at);
          break;
        }
        case "REVISI": {
          const at = new Date(subtractBusinessDays(now, 2).getTime() - 3 * HOUR);
          lead = new Date(at.getTime() - 3 * DAY);
          push({ transition: "T2", from: "LEAD", to: "DIPROSES", by: processor.id, at: new Date(at.getTime() - 2 * DAY) });
          book(at);
          const reason = REVISI_REASONS[n % REVISI_REASONS.length]!;
          push({ transition: "T7", from: "BOOKED", to: "REVISI", by: verifier.id, at: new Date(at.getTime() + 2 * HOUR), reason });
          break;
        }
        case "TERVERIFIKASI": {
          let at = new Date(now.getTime() - (plan.daysAgo ?? 0) * DAY);
          if (plan.monthSlot) {
            const [i, total] = plan.monthSlot;
            const monthStart = Date.parse(`${periodOf(now)}T00:00:00+07:00`);
            at = new Date(monthStart + ((now.getTime() - monthStart) * (i + 1)) / (total + 1));
          }
          lead = new Date(at.getTime() - 5 * DAY);
          push({ transition: "T2", from: "LEAD", to: "DIPROSES", by: processor.id, at: new Date(at.getTime() - 4 * DAY) });
          book(new Date(at.getTime() - 3 * DAY));
          if (plan.revisedOnce) {
            const reason = REVISI_REASONS[(n + 1) % REVISI_REASONS.length]!;
            push({ transition: "T7", from: "BOOKED", to: "REVISI", by: verifier.id, at: new Date(at.getTime() - 2 * DAY), reason });
            push({ transition: "T8", from: "REVISI", to: "BOOKED", by: processor.id, at: new Date(at.getTime() - DAY) });
          }
          push({ transition: "T6", from: "BOOKED", to: "TERVERIFIKASI", by: verifier.id, at });
          verifiedAt = at;
          break;
        }
        case "BATAL": {
          if (plan.cancelFrom === "TERVERIFIKASI") {
            const vAt = new Date(now.getTime() - plan.verifiedDaysAgo! * DAY);
            lead = new Date(vAt.getTime() - 5 * DAY);
            push({ transition: "T2", from: "LEAD", to: "DIPROSES", by: processor.id, at: new Date(vAt.getTime() - 4 * DAY) });
            book(new Date(vAt.getTime() - 3 * DAY));
            push({ transition: "T6", from: "BOOKED", to: "TERVERIFIKASI", by: verifier.id, at: vAt });
            verifiedAt = vAt;
            const cAt = new Date(now.getTime() - plan.cancelledDaysAgo! * DAY);
            cancelReason = "Rekening ditutup nasabah dalam masa retensi.";
            push({ transition: "T9", from: "TERVERIFIKASI", to: "BATAL", by: processor.id, at: cAt, reason: cancelReason });
            cancelledAt = cAt;
          } else {
            lead = new Date(now.getTime() - plan.daysAgo! * DAY);
            let from: Status = "LEAD";
            if (plan.cancelFrom === "DIPROSES") {
              push({ transition: "T2", from: "LEAD", to: "DIPROSES", by: processor.id, at: new Date(lead.getTime() + DAY) });
              from = "DIPROSES";
            }
            const cAt = new Date(lead.getTime() + 2 * DAY);
            cancelReason = CANCEL_REASONS[n % CANCEL_REASONS.length]!;
            push({ transition: "T4", from, to: "BATAL", by: referrer.id, at: cAt, reason: cancelReason });
            cancelledAt = cAt;
          }
          break;
        }
      }

      events.unshift({ transition: "T1", from: null, to: "LEAD", by: creator.id, at: lead });
      const lastAt = events[events.length - 1]!.at;
      const booked = bookedAt !== null;

      referralRows.push({
        id,
        referrer_id: referrer.id,
        processor_id: processor.id,
        verifier_id: hasVerifier ? verifier.id : null,
        created_by: creator.id,
        product_id: productIds[productIdx],
        customer_nickname: `${NICKNAMES[n % NICKNAMES.length]} ${String.fromCharCode(65 + ((n * 7) % 26))}. (${String(n).padStart(3, "0")})`,
        customer_phone: phone,
        customer_phone_normalized: phoneDigits,
        cif: plan.bookingCif ?? cif,
        customer_key: customerKey,
        account_number: booked ? `999${String(5000000 + n)}` : null,
        application_number: booked && productIdx >= 6 ? `APL-${String(n).padStart(5, "0")}` : null,
        notes: plan.edge ? `Data contoh: ${plan.edge}` : LEAD_NOTES[n % LEAD_NOTES.length],
        lead_date: jakartaDate(lead),
        status: plan.status,
        possible_duplicate: plan.bookingCif !== undefined,
        booked_at: bookedAt,
        verified_at: verifiedAt,
        cancelled_at: cancelledAt,
        cancel_reason: cancelReason,
        created_at: lead,
        updated_at: lastAt,
      });

      for (const e of events) {
        logRows.push({
          referral_id: id,
          transition: e.transition,
          from_status: e.from,
          to_status: e.to,
          changed_by: e.by,
          reason: e.reason ?? null,
          created_at: e.at,
        });
        auditRows.push({
          user_id: e.by,
          action: `referral.${e.transition}`,
          entity: "referral",
          entity_id: id,
          details: JSON.stringify({
            from: e.from, to: e.to,
            ...(e.transition === "T1" && plan.createdBy && creator.id !== referrer.id ? { onBehalfOf: referrer.id } : {}),
          }),
          created_at: e.at,
        });
        if (e.transition === "T6" || e.transition === "T7") {
          verificationRows.push({
            referral_id: id,
            verifier_id: verifier.id,
            result: e.transition === "T6" ? "DISETUJUI" : "REVISI",
            reason: e.reason ?? null,
            created_at: e.at,
          });
        }
      }

      // Reward ledger -----------------------------------------------------
      if (verifiedAt) {
        const ruleId = ruleIds[productIdx]!;
        const period = periodOf(verifiedAt);
        const hakRows: Row[] = referrer.id === processor.id
          ? [{ user_id: referrer.id, role: "PERUJUK", share_percent: 100, amount: POINTS }]
          : [
              { user_id: referrer.id, role: "PERUJUK", share_percent: REFERRER_SHARE, amount: (POINTS * REFERRER_SHARE) / 100 },
              { user_id: processor.id, role: "PEMROSES", share_percent: PROCESSOR_SHARE, amount: (POINTS * PROCESSOR_SHARE) / 100 },
            ];
        for (const r of hakRows) {
          const hakId = randomUUID();
          ledgerRows.push({
            id: hakId, ...r, referral_id: id, rule_id: ruleId, period, entry_type: "HAK",
            base_value: POINTS, reverses_id: null, created_at: verifiedAt,
          });
          const withinRetention = cancelledAt !== null
            && jakartaDate(cancelledAt) <= addMonths(jakartaDate(verifiedAt), RETENTION_MONTHS);
          if (withinRetention) {
            ledgerRows.push({
              id: randomUUID(), ...r, amount: -Number(r.amount), referral_id: id, rule_id: ruleId,
              period: periodOf(cancelledAt!), entry_type: "CLAWBACK", base_value: POINTS,
              reverses_id: hakId, created_at: cancelledAt,
            });
          }
        }
      }
    });

    await insertRows(client, "referrals", referralRows);
    await insertRows(client, "referral_status_logs", logRows);
    await insertRows(client, "verifications", verificationRows);
    await insertRows(client, "reward_ledger", ledgerRows);

    // Edge case 1: a second staff member tried to record the same customer +
    // product, was rejected as duplicate, and filed a dispute.
    const disputedId = idByEdge.get(EDGE.DISPUTE)!;
    const claimant = user("ob2");
    const disputeAt = new Date(now.getTime() - 5 * DAY);
    const { rows: disputeRows } = await client.query<{ id: string }>(
      `INSERT INTO disputes (referral_id, claimant_id, reason, created_at) VALUES ($1, $2, $3, $4) RETURNING id`,
      [disputedId, claimant.id, "Nasabah ini saya antar ke CS lebih dulu minggu lalu.", disputeAt],
    );
    auditRows.push({
      user_id: claimant.id, action: "dispute.create", entity: "dispute",
      entity_id: disputeRows[0]!.id, details: JSON.stringify({ referralId: disputedId }), created_at: disputeAt,
    });

    // Edge case 7: two disputes already decided by the Branch Manager.
    const bm = user("bm");
    const decided: Array<{ edge: string; claimant: string; decision: string; reason: string; note: string; from?: string }> = [
      {
        edge: EDGE.DISPUTE_KEPT, claimant: "driver2", decision: "TETAP_PERUJUK_PERTAMA",
        reason: "Saya yang pertama menyapa nasabah di parkiran.",
        note: "Lead tercatat lebih dulu oleh perujuk pertama dan nasabah mengonfirmasi.",
      },
      {
        edge: EDGE.DISPUTE_MOVED, claimant: "ob4", decision: "DIPINDAH_KE_PENGAJU", from: "teller2",
        reason: "Nasabah ini saya antar dan perkenalkan ke Teller sejak awal.",
        note: "Nasabah mengonfirmasi diantar oleh pengaju.",
      },
    ];
    for (const d of decided) {
      const referralId = idByEdge.get(d.edge)!;
      const claimantUser = user(d.claimant);
      const filedAt = new Date(now.getTime() - 15 * DAY);
      const decidedAt = new Date(now.getTime() - 14 * DAY);
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO disputes (referral_id, claimant_id, reason, status, decision_note, decided_by, decided_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [referralId, claimantUser.id, d.reason, d.decision, d.note, bm.id, decidedAt, filedAt],
      );
      const disputeId = rows[0]!.id;
      auditRows.push({
        user_id: claimantUser.id, action: "dispute.create", entity: "dispute",
        entity_id: disputeId, details: JSON.stringify({ referralId }), created_at: filedAt,
      });
      const details: Record<string, unknown> = { referralId, decision: d.decision, note: d.note };
      if (d.from) {
        details.fromReferrer = user(d.from).id;
        details.toReferrer = claimantUser.id;
        auditRows.push({
          user_id: bm.id, action: "referral.referrer_change", entity: "referral", entity_id: referralId,
          details: JSON.stringify({ from: user(d.from).id, to: claimantUser.id, disputeId }), created_at: decidedAt,
        });
      }
      auditRows.push({
        user_id: bm.id, action: "dispute.decide", entity: "dispute",
        entity_id: disputeId, details: JSON.stringify(details), created_at: decidedAt,
      });
    }

    await insertRows(client, "audit_logs", auditRows);

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const ownerUrl = process.env.DATABASE_URL_OWNER;
  const password = process.env.SEED_PASSWORD;
  if (!ownerUrl || !password) {
    console.error("DATABASE_URL_OWNER and SEED_PASSWORD must be set in .env");
    process.exit(1);
  }
  runSeed(ownerUrl, { password })
    .then(() => console.log("Seed complete: 23 users, 8 products, 176 referrals, 3 disputes. Accounts: docs/AKUN_SEED.md"))
    .catch((err: unknown) => {
      console.error("Seed failed:", err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
