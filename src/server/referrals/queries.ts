/**
 * Read models for the referral screens (T08). Every query runs through
 * withUser(), so RLS decides which rows exist for the viewer; the extra
 * where-clauses here only narrow the result to the requested tab.
 *
 * List views return masked phone, CIF and account numbers. Full values are
 * returned only by getReferralDetail, which RLS limits to parties allowed to
 * see the referral.
 *
 * No Next.js imports, so tests can call these directly.
 */
import { and, asc, desc, eq, ilike, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { Tx, WithUser } from "@/db/client";
import { appConfig, disputes, positionRoles, positions, products, referralStatusLogs, referrals, users, verifications } from "@/db/schema";
import {
  availableTransitions,
  isAppRole,
  queueAge,
  REFERRAL_STATUSES,
  slaDaysFromConfig,
  type AppRole,
  type DisputeStatus,
  type ReferralStatus,
  type TransitionId,
} from "@/domain/referral";
import { maskTail } from "@/lib/mask";

const referrer = alias(users, "referrer");
const processor = alias(users, "processor");
const verifier = alias(users, "verifier");
const creator = alias(users, "creator");

export async function rolesOf(tx: Tx, userId: string): Promise<AppRole[]> {
  const rows = await tx
    .select({ role: positionRoles.role })
    .from(users)
    .innerJoin(positionRoles, eq(positionRoles.positionCode, users.positionCode))
    .where(and(eq(users.id, userId), eq(users.active, true)));
  return rows.map((r) => r.role).filter((r): r is AppRole => isAppRole(r));
}

// ---------------------------------------------------------------------------
// Referral saya (list)
// ---------------------------------------------------------------------------

export const LIST_TABS = ["perujuk", "pemroses"] as const;
export type ListTab = (typeof LIST_TABS)[number];

/** Filters come from the URL: parse leniently, ignore anything invalid. */
export const listFilterSchema = z.object({
  tab: z.enum(LIST_TABS).catch("perujuk"),
  status: z.enum(REFERRAL_STATUSES).optional().catch(undefined),
  productId: z.uuid().optional().catch(undefined),
  /** Free-text search: customer nickname, or the trailing digits of phone, CIF or account number. */
  q: z
    .string()
    .trim()
    .max(50)
    .transform((v) => v || undefined)
    .optional()
    .catch(undefined),
  /** 1-based page for listMyReferralsPage. */
  page: z.coerce.number().int().min(1).max(1000).optional().catch(undefined),
});
export type ListFilter = z.infer<typeof listFilterSchema>;

/** Escape LIKE wildcards so user input matches literally (Postgres default escape is backslash). */
function likeLiteral(v: string): string {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Search condition for list screens. Matches the nickname anywhere, or, when the
 * query holds at least 3 digits, the end of the phone/CIF/account number (what a
 * user sees in the masked list). Searches only rows RLS already shows the viewer.
 */
export function referralSearchCondition(q: string | undefined): SQL | undefined {
  if (!q) return undefined;
  const conds: SQL[] = [ilike(referrals.customerNickname, `%${likeLiteral(q)}%`)];
  const digits = q.replace(/\D/g, "");
  if (digits.length >= 3) {
    const tail = `%${digits}`;
    conds.push(
      sql`${referrals.customerPhoneNormalized} like ${tail}`,
      sql`${referrals.cif} like ${tail}`,
      sql`${referrals.accountNumber} like ${tail}`,
    );
  }
  return or(...conds);
}

export interface ReferralListItem {
  id: string;
  status: ReferralStatus;
  leadDate: string;
  productName: string;
  customerNickname: string | null;
  phoneMasked: string | null;
  cifMasked: string | null;
  accountMasked: string | null;
  referrerName: string;
  processorName: string;
}

export const LIST_LIMIT = 200;

export async function listMyReferrals(
  withUser: WithUser,
  userId: string,
  filter: ListFilter,
): Promise<ReferralListItem[]> {
  return withUser(userId, async (tx) => {
    const conds = [filter.tab === "perujuk" ? eq(referrals.referrerId, userId) : eq(referrals.processorId, userId)];
    if (filter.status) conds.push(eq(referrals.status, filter.status));
    if (filter.productId) conds.push(eq(referrals.productId, filter.productId));

    const rows = await tx
      .select({
        id: referrals.id,
        status: referrals.status,
        leadDate: referrals.leadDate,
        productName: products.name,
        customerNickname: referrals.customerNickname,
        customerPhone: referrals.customerPhone,
        cif: referrals.cif,
        accountNumber: referrals.accountNumber,
        referrerName: referrer.name,
        processorName: processor.name,
      })
      .from(referrals)
      .innerJoin(products, eq(products.id, referrals.productId))
      .innerJoin(referrer, eq(referrer.id, referrals.referrerId))
      .innerJoin(processor, eq(processor.id, referrals.processorId))
      .where(and(...conds))
      .orderBy(desc(referrals.createdAt))
      .limit(LIST_LIMIT);

    return rows.map(({ customerPhone, cif, accountNumber, ...r }) => ({
      ...r,
      phoneMasked: maskTail(customerPhone),
      cifMasked: maskTail(cif),
      accountMasked: maskTail(accountNumber),
    }));
  });
}

export const PAGE_SIZE = 25;

/** "Referral saya" with search and pages: same rows as listMyReferrals, PAGE_SIZE at a time. */
export async function listMyReferralsPage(
  withUser: WithUser,
  userId: string,
  filter: ListFilter,
): Promise<{ items: ReferralListItem[]; page: number; hasMore: boolean }> {
  const page = filter.page ?? 1;
  return withUser(userId, async (tx) => {
    const conds: (SQL | undefined)[] = [
      filter.tab === "perujuk" ? eq(referrals.referrerId, userId) : eq(referrals.processorId, userId),
    ];
    if (filter.status) conds.push(eq(referrals.status, filter.status));
    if (filter.productId) conds.push(eq(referrals.productId, filter.productId));
    conds.push(referralSearchCondition(filter.q));

    const rows = await tx
      .select({
        id: referrals.id,
        status: referrals.status,
        leadDate: referrals.leadDate,
        productName: products.name,
        customerNickname: referrals.customerNickname,
        customerPhone: referrals.customerPhone,
        cif: referrals.cif,
        accountNumber: referrals.accountNumber,
        referrerName: referrer.name,
        processorName: processor.name,
      })
      .from(referrals)
      .innerJoin(products, eq(products.id, referrals.productId))
      .innerJoin(referrer, eq(referrer.id, referrals.referrerId))
      .innerJoin(processor, eq(processor.id, referrals.processorId))
      .where(and(...conds))
      .orderBy(desc(referrals.createdAt), desc(referrals.id))
      .limit(PAGE_SIZE + 1)
      .offset((page - 1) * PAGE_SIZE);

    const items = rows.slice(0, PAGE_SIZE).map(({ customerPhone, cif, accountNumber, ...r }) => ({
      ...r,
      phoneMasked: maskTail(customerPhone),
      cifMasked: maskTail(cif),
      accountMasked: maskTail(accountNumber),
    }));
    return { items, page, hasMore: rows.length > PAGE_SIZE };
  });
}

export interface NavCounts {
  /** BOOKED referrals waiting for the viewer as verifier. */
  verifyQueue: number;
  /** LEAD and REVISI referrals the viewer must act on as processor. */
  processorTodo: number;
  /** Open disputes the viewer can see (all of them for Branch Manager, via RLS). */
  openDisputes: number;
}

/** Menu badges: one round trip, counts only. */
export async function navCounts(withUser: WithUser, userId: string): Promise<NavCounts> {
  return withUser(userId, async (tx) => {
    const [row] = await tx
      .select({
        verifyQueue: sql<number>`count(*) filter (where ${referrals.verifierId} = ${userId} and ${referrals.status} = 'BOOKED')::int`,
        processorTodo: sql<number>`count(*) filter (where ${referrals.processorId} = ${userId} and ${referrals.status} in ('LEAD', 'REVISI'))::int`,
        openDisputes: sql<number>`(select count(*)::int from ${disputes} where ${disputes.status} = 'TERBUKA')`,
      })
      .from(referrals)
      .where(
        and(
          or(eq(referrals.verifierId, userId), eq(referrals.processorId, userId)),
          inArray(referrals.status, ["BOOKED", "LEAD", "REVISI"]),
        ),
      );
    return {
      verifyQueue: row?.verifyQueue ?? 0,
      processorTodo: row?.processorTodo ?? 0,
      openDisputes: row?.openDisputes ?? 0,
    };
  });
}

export interface ReferralSummary {
  byStatus: Record<ReferralStatus, number>;
  asReferrer: Record<ReferralStatus, number>;
  asProcessor: Record<ReferralStatus, number>;
  isProcessor: boolean;
  isVerifier: boolean;
  isBranchManager: boolean;
  queue: number;
  overdueQueue: number;
  openDisputes: number;
}

function emptyStatusMap(): Record<ReferralStatus, number> {
  return Object.fromEntries(REFERRAL_STATUSES.map((s) => [s, 0])) as Record<ReferralStatus, number>;
}

/** Beranda: split referral counts, verification queue (with overdue), and open disputes for BM. */
export async function referralSummary(
  withUser: WithUser,
  userId: string,
  now: Date = new Date(),
): Promise<ReferralSummary> {
  return withUser(userId, async (tx) => {
    const roles = await rolesOf(tx, userId);
    const isProcessor = roles.includes("pemroses");
    const isBranchManager = roles.includes("branch_manager");
    const isVerifier = roles.includes("verifikator") || isBranchManager;

    const rows = await tx
      .select({
        status: referrals.status,
        total: sql<number>`count(*)::int`,
        asReferrer: sql<number>`count(*) filter (where ${referrals.referrerId} = ${userId})::int`,
        asProcessor: sql<number>`count(*) filter (where ${referrals.processorId} = ${userId})::int`,
      })
      .from(referrals)
      .where(or(eq(referrals.referrerId, userId), eq(referrals.processorId, userId)))
      .groupBy(referrals.status);

    const byStatus = emptyStatusMap();
    const asReferrer = emptyStatusMap();
    const asProcessor = emptyStatusMap();
    for (const r of rows) {
      byStatus[r.status] = r.total;
      asReferrer[r.status] = r.asReferrer;
      asProcessor[r.status] = r.asProcessor;
    }

    let queue = 0;
    let overdueQueue = 0;
    if (isVerifier) {
      const [cfg] = await tx
        .select({ value: appConfig.value })
        .from(appConfig)
        .where(eq(appConfig.key, "verification_sla_business_days"));
      const slaDays = slaDaysFromConfig(cfg?.value);
      const enteredQueueAt = enteredQueueAtSql();
      const qRows = await tx
        .select({ enteredQueueAt })
        .from(referrals)
        .where(and(eq(referrals.verifierId, userId), eq(referrals.status, "BOOKED")));
      queue = qRows.length;
      overdueQueue = qRows.filter((q) => queueAge(q.enteredQueueAt, now, slaDays).overdue).length;
    }

    let openDisputes = 0;
    if (isBranchManager) {
      const [d] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(disputes)
        .where(eq(disputes.status, "TERBUKA"));
      openDisputes = d?.n ?? 0;
    }

    return { byStatus, asReferrer, asProcessor, isProcessor, isVerifier, isBranchManager, queue, overdueQueue, openDisputes };
  });
}

export interface MyDisputeItem {
  id: string;
  referralId: string | null;
  productName: string | null;
  status: DisputeStatus;
  reason: string;
  decisionNote: string | null;
  createdAt: Date;
  decidedAt: Date | null;
}

/** Disputes filed by the viewer; left-joins referral so RLS-hidden rows stay trackable without leaking details. */
export async function listMyDisputes(withUser: WithUser, userId: string): Promise<MyDisputeItem[]> {
  return withUser(userId, async (tx) => {
    return tx
      .select({
        id: disputes.id,
        referralId: referrals.id,
        productName: products.name,
        status: disputes.status,
        reason: disputes.reason,
        decisionNote: disputes.decisionNote,
        createdAt: disputes.createdAt,
        decidedAt: disputes.decidedAt,
      })
      .from(disputes)
      .leftJoin(referrals, eq(referrals.id, disputes.referralId))
      .leftJoin(products, eq(products.id, referrals.productId))
      .where(eq(disputes.claimantId, userId))
      .orderBy(desc(disputes.createdAt))
      .limit(20);
  });
}

/** Next BOOKED referral waiting in the viewer's verification queue (excluding the current one). */
export async function getNextVerificationQueue(
  withUser: WithUser,
  userId: string,
  excludeId?: string,
): Promise<{ nextId: string | null; remaining: number }> {
  return withUser(userId, async (tx) => {
    const enteredQueueAt = enteredQueueAtSql();
    const conds = [eq(referrals.verifierId, userId), eq(referrals.status, "BOOKED")];
    if (excludeId && z.uuid().safeParse(excludeId).success) conds.push(ne(referrals.id, excludeId));
    const rows = await tx
      .select({ id: referrals.id })
      .from(referrals)
      .where(and(...conds))
      .orderBy(asc(enteredQueueAt), asc(referrals.id));
    return { nextId: rows[0]?.id ?? null, remaining: rows.length };
  });
}

// ---------------------------------------------------------------------------
// Antrean verifikasi (T10)
// ---------------------------------------------------------------------------

export interface QueueItem {
  id: string;
  productName: string;
  customerNickname: string | null;
  phoneMasked: string | null;
  cifMasked: string | null;
  accountMasked: string | null;
  referrerName: string;
  processorName: string;
  /** When the referral last entered BOOKED (T5 or T8). */
  enteredQueueAt: Date;
  businessDaysWaiting: number;
  overdue: boolean;
  possibleDuplicate: boolean;
}

/**
 * BOOKED referrals assigned to the viewer as verifier, oldest first. Only the
 * viewer's own assignments: Branch Manager oversight of other queues is the
 * dashboard (T11). Queue age counts from the last entry into BOOKED, so a
 * resubmission after REVISI starts a fresh SLA clock.
 */
/** When a referral last entered BOOKED (T5 or T8): the start of its queue age. */
export function enteredQueueAtSql() {
  return sql<Date>`coalesce(
      (select max(l.created_at) from ${referralStatusLogs} l
        where l.referral_id = ${referrals.id} and l.to_status = 'BOOKED'),
      ${referrals.bookedAt}, ${referrals.createdAt})`.mapWith((v: string | Date) => new Date(v));
}

export async function listVerificationQueue(
  withUser: WithUser,
  userId: string,
  now: Date = new Date(),
  /** Optional search, same rules as "Referral saya". */
  q?: string,
): Promise<{ slaDays: number; items: QueueItem[] }> {
  return withUser(userId, async (tx) => {
    const [cfg] = await tx
      .select({ value: appConfig.value })
      .from(appConfig)
      .where(eq(appConfig.key, "verification_sla_business_days"));
    const slaDays = slaDaysFromConfig(cfg?.value);

    const enteredQueueAt = enteredQueueAtSql();

    const rows = await tx
      .select({
        id: referrals.id,
        productName: products.name,
        customerNickname: referrals.customerNickname,
        customerPhone: referrals.customerPhone,
        cif: referrals.cif,
        accountNumber: referrals.accountNumber,
        referrerName: referrer.name,
        processorName: processor.name,
        possibleDuplicate: referrals.possibleDuplicate,
        enteredQueueAt,
      })
      .from(referrals)
      .innerJoin(products, eq(products.id, referrals.productId))
      .innerJoin(referrer, eq(referrer.id, referrals.referrerId))
      .innerJoin(processor, eq(processor.id, referrals.processorId))
      .where(and(eq(referrals.verifierId, userId), eq(referrals.status, "BOOKED"), referralSearchCondition(q)))
      .orderBy(asc(enteredQueueAt), asc(referrals.id))
      .limit(LIST_LIMIT);

    const items = rows.map(({ customerPhone, cif, accountNumber, ...r }) => {
      const age = queueAge(r.enteredQueueAt, now, slaDays);
      return {
        ...r,
        phoneMasked: maskTail(customerPhone),
        cifMasked: maskTail(cif),
        accountMasked: maskTail(accountNumber),
        businessDaysWaiting: age.businessDays,
        overdue: age.overdue,
      };
    });
    return { slaDays, items };
  });
}

// ---------------------------------------------------------------------------
// Detail referral
// ---------------------------------------------------------------------------

export interface ReferralDetail {
  id: string;
  status: ReferralStatus;
  leadDate: string;
  productName: string;
  customerNickname: string | null;
  customerPhone: string | null;
  cif: string | null;
  accountNumber: string | null;
  applicationNumber: string | null;
  notes: string | null;
  possibleDuplicate: boolean;
  cancelReason: string | null;
  referrer: { id: string; name: string };
  processor: { id: string; name: string };
  verifier: { id: string; name: string } | null;
  createdByName: string;
  timeline: Array<{
    id: string;
    transition: string;
    fromStatus: ReferralStatus | null;
    toStatus: ReferralStatus;
    changedByName: string;
    reason: string | null;
    createdAt: Date;
  }>;
  verifications: Array<{ id: string; result: string; reason: string | null; verifierName: string; createdAt: Date }>;
  /** Transitions the viewer may start now (buttons). The server re-checks every one. */
  actions: TransitionId[];
}

/** Detail for a referral the viewer may see, or null (not found or hidden by RLS). */
export async function getReferralDetail(
  withUser: WithUser,
  userId: string,
  referralId: string,
): Promise<ReferralDetail | null> {
  if (!z.uuid().safeParse(referralId).success) return null;
  return withUser(userId, async (tx) => {
    const [r] = await tx
      .select({
        row: referrals,
        productName: products.name,
        referrerName: referrer.name,
        processorName: processor.name,
        verifierName: verifier.name,
        createdByName: creator.name,
      })
      .from(referrals)
      .innerJoin(products, eq(products.id, referrals.productId))
      .innerJoin(referrer, eq(referrer.id, referrals.referrerId))
      .innerJoin(processor, eq(processor.id, referrals.processorId))
      .innerJoin(creator, eq(creator.id, referrals.createdBy))
      .leftJoin(verifier, eq(verifier.id, referrals.verifierId))
      .where(eq(referrals.id, referralId));
    if (!r) return null;
    const row = r.row;

    const changer = alias(users, "changer");
    const timeline = await tx
      .select({
        id: referralStatusLogs.id,
        transition: referralStatusLogs.transition,
        fromStatus: referralStatusLogs.fromStatus,
        toStatus: referralStatusLogs.toStatus,
        changedByName: changer.name,
        reason: referralStatusLogs.reason,
        createdAt: referralStatusLogs.createdAt,
      })
      .from(referralStatusLogs)
      .innerJoin(changer, eq(changer.id, referralStatusLogs.changedBy))
      .where(eq(referralStatusLogs.referralId, row.id))
      .orderBy(asc(referralStatusLogs.createdAt), asc(referralStatusLogs.id));

    const checker = alias(users, "checker");
    const verifs = await tx
      .select({
        id: verifications.id,
        result: verifications.result,
        reason: verifications.reason,
        verifierName: checker.name,
        createdAt: verifications.createdAt,
      })
      .from(verifications)
      .innerJoin(checker, eq(checker.id, verifications.verifierId))
      .where(eq(verifications.referralId, row.id))
      .orderBy(asc(verifications.createdAt));

    const roles = await rolesOf(tx, userId);
    const actions = availableTransitions({ id: userId, roles }, row);

    return {
      id: row.id,
      status: row.status,
      leadDate: row.leadDate,
      productName: r.productName,
      customerNickname: row.customerNickname,
      customerPhone: row.customerPhone,
      cif: row.cif,
      accountNumber: row.accountNumber,
      applicationNumber: row.applicationNumber,
      notes: row.notes,
      possibleDuplicate: row.possibleDuplicate,
      cancelReason: row.cancelReason,
      referrer: { id: row.referrerId, name: r.referrerName },
      processor: { id: row.processorId, name: r.processorName },
      verifier: row.verifierId && r.verifierName ? { id: row.verifierId, name: r.verifierName } : null,
      createdByName: r.createdByName,
      timeline,
      verifications: verifs,
      actions,
    };
  });
}

// ---------------------------------------------------------------------------
// Form options (Catat lead, ganti pemroses)
// ---------------------------------------------------------------------------

export interface PersonOption {
  id: string;
  name: string;
  positionName: string;
}

export interface LeadFormOptions {
  products: Array<{ id: string; name: string }>;
  /** Active users holding the pemroses role (everyone may pick a target processor). */
  processors: PersonOption[];
  /** Active users the viewer may record for; empty unless bbc or pemroses. */
  referrers: PersonOption[];
  canRecordForOthers: boolean;
  canPickAnyProcessor: boolean;
  isProcessor: boolean;
}

async function activeUsersWithRole(tx: Tx, role?: AppRole): Promise<PersonOption[]> {
  const base = tx
    .selectDistinct({ id: users.id, name: users.name, positionName: positions.name, staffCode: users.staffCode })
    .from(users)
    .innerJoin(positions, eq(positions.code, users.positionCode));
  const rows = role
    ? await base
        .innerJoin(positionRoles, eq(positionRoles.positionCode, users.positionCode))
        .where(and(eq(users.active, true), eq(positionRoles.role, role)))
        .orderBy(asc(users.staffCode))
    : await base.where(eq(users.active, true)).orderBy(asc(users.staffCode));
  return rows.map(({ id, name, positionName }) => ({ id, name, positionName }));
}

export async function getLeadFormOptions(withUser: WithUser, userId: string): Promise<LeadFormOptions> {
  return withUser(userId, async (tx) => {
    const roles = await rolesOf(tx, userId);
    const isProcessor = roles.includes("pemroses");
    const canPickAnyProcessor = roles.includes("bbc");
    const canRecordForOthers = canPickAnyProcessor || isProcessor;
    const [productRows, processorRows] = await Promise.all([
      tx.select({ id: products.id, name: products.name }).from(products).where(eq(products.active, true)).orderBy(asc(products.name)),
      activeUsersWithRole(tx, "pemroses"),
    ]);
    return {
      products: productRows,
      processors: processorRows,
      referrers: canRecordForOthers ? await activeUsersWithRole(tx) : [],
      canRecordForOthers,
      canPickAnyProcessor,
      isProcessor,
    };
  });
}

/** Active processors, for the T3 "ganti pemroses" picker. */
export async function listProcessors(withUser: WithUser, userId: string): Promise<PersonOption[]> {
  return withUser(userId, (tx) => activeUsersWithRole(tx, "pemroses"));
}

/** Products for the list filter. */
export async function listProducts(withUser: WithUser, userId: string) {
  return withUser(userId, (tx) =>
    tx.select({ id: products.id, name: products.name }).from(products).orderBy(asc(products.name)),
  );
}
