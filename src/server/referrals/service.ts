/**
 * Referral status actions T1–T9 (T07).
 *
 * Every action runs in one withUser() transaction: load the actor and the
 * referral through RLS, check the domain rules, write the change, the
 * referral_status_logs row and the audit_logs row. Any failure rolls back
 * everything.
 *
 * actorId must come from the server-side session (see actions/referral.ts).
 * Inputs are untrusted and validated with Zod here. This module has no
 * Next.js imports so tests can call it directly, as a "direct request".
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Tx, WithUser } from "@/db/client";
import {
  auditLogs,
  disputes,
  positionRoles,
  products,
  referralStatusLogs,
  referrals,
  rewardLedger,
  rewardRules,
  users,
  verifications,
  verifierFallbacks,
  verifierRouting,
} from "@/db/schema";
import {
  checkCreateLead,
  checkDisputeDecision,
  checkVerifierReassign,
  DISPUTE_DECISIONS,
  type DisputeDecision,
  checkTransition,
  customerKey,
  isAppRole,
  isPossibleDuplicateAtBooking,
  normalizePhone,
  REFERRAL_STATUSES,
  resolveVerifier,
  type Actor,
  type AppRole,
  type ReferralStatus,
  type TransitionId,
} from "@/domain/referral";
import { activeRule, baseValue, clawbackEntries, splitReward, type RewardRule } from "@/domain/reward";
import { jakartaDate, periodOf } from "@/lib/dates";

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

export type ErrorStatus = 400 | 403 | 404 | 409 | 500;

export interface DuplicateInfo {
  referrerName: string;
  leadDate: string;
}

export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      status: ErrorStatus;
      code: string;
      message: string;
      duplicate?: DuplicateInfo;
      /** Input field the error is about (first invalid path), so the form can show it next to that field. */
      field?: string;
    };

/** Thrown inside the transaction to roll it back; turned into an ActionResult. */
export class ActionError extends Error {
  constructor(
    readonly status: ErrorStatus,
    readonly code: string,
    message: string,
    readonly duplicate?: DuplicateInfo,
  ) {
    super(message);
  }
}

export function fail(status: ErrorStatus, code: string, message: string, duplicate?: DuplicateInfo): never {
  throw new ActionError(status, code, message, duplicate);
}

const GENERIC_ERROR = "Terjadi kesalahan. Coba lagi beberapa saat lagi.";
const NOT_FOUND = "Referral tidak ditemukan";
const INVALID_INPUT = "Data yang dikirim tidak valid";

/** First invalid input path, for field-level error display. Never contains values. */
export function firstField(error: z.ZodError): string | undefined {
  const f = error.issues[0]?.path[0];
  return typeof f === "string" ? f : undefined;
}

function pgCode(err: unknown): string | undefined {
  const e = err as { code?: unknown; cause?: { code?: unknown } };
  const code = e.cause?.code ?? e.code;
  return typeof code === "string" ? code : undefined;
}

/** Map any error to a safe result: no SQL, stack traces or internal ids reach the user. */
export function toResult(err: unknown): ActionResult<never> {
  if (err instanceof ActionError) {
    return {
      ok: false,
      status: err.status,
      code: err.code,
      message: err.message,
      ...(err.duplicate ? { duplicate: err.duplicate } : {}),
    };
  }
  // Unique index on (customer_key, product_id) for active referrals: a concurrent duplicate.
  if (pgCode(err) === "23505") {
    return { ok: false, status: 409, code: "DUPLICATE", message: "Nasabah dan produk ini sudah direferralkan" };
  }
  console.error("referral action failed", err);
  return { ok: false, status: 500, code: "INTERNAL", message: GENERIC_ERROR };
}

export interface ServiceDeps {
  withUser: WithUser;
  /** Clock, injectable for tests. */
  now?: () => Date;
}

// ---------------------------------------------------------------------------
// Shared loaders (all through RLS as the actor)
// ---------------------------------------------------------------------------

interface UserWithRoles extends Actor {
  name: string;
  positionCode: string;
}

/** An active user and their app roles, or null. */
async function loadActiveUser(tx: Tx, userId: string): Promise<UserWithRoles | null> {
  const rows = await tx
    .select({ id: users.id, name: users.name, positionCode: users.positionCode, role: positionRoles.role })
    .from(users)
    .leftJoin(positionRoles, eq(positionRoles.positionCode, users.positionCode))
    .where(and(eq(users.id, userId), eq(users.active, true)));
  const first = rows[0];
  if (!first) return null;
  const roles = rows.map((r) => r.role).filter((r): r is AppRole => r !== null && isAppRole(r));
  return { id: first.id, name: first.name, positionCode: first.positionCode, roles };
}

/** Position that processes leads from staff who cannot process their own. */
export const DEFAULT_PROCESSOR_POSITION = "BFTM";

/**
 * Processor used when the form leaves it empty: the actor themselves when they
 * hold the pemroses role, otherwise the first active BFTM (by staff code).
 */
async function resolveDefaultProcessor(tx: Tx, actor: UserWithRoles): Promise<string | null> {
  if (actor.roles.includes("pemroses")) return actor.id;
  const [row] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.positionCode, DEFAULT_PROCESSOR_POSITION), eq(users.active, true)))
    .orderBy(users.staffCode)
    .limit(1);
  return row?.id ?? null;
}

async function requireActor(tx: Tx, actorId: string): Promise<UserWithRoles> {
  return (await loadActiveUser(tx, actorId)) ?? fail(403, "FORBIDDEN", "Anda tidak berhak melakukan aksi ini");
}

async function findDuplicate(tx: Tx, key: string, productId: string) {
  const res = await tx.execute<{ referral_id: string; referrer_name: string; lead_date: string }>(
    sql`select referral_id, referrer_name, lead_date::text as lead_date from app.find_active_duplicate(${key}, ${productId}::uuid)`,
  );
  return res.rows[0] ?? null;
}

async function writeLogs(
  tx: Tx,
  entry: {
    referralId: string;
    actorId: string;
    transition: "T1" | TransitionId;
    from: ReferralStatus | null;
    to: ReferralStatus;
    reason?: string | null;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  await tx.insert(referralStatusLogs).values({
    referralId: entry.referralId,
    transition: entry.transition,
    fromStatus: entry.from,
    toStatus: entry.to,
    changedBy: entry.actorId,
    reason: entry.reason ?? null,
  });
  await tx.insert(auditLogs).values({
    userId: entry.actorId,
    action: `referral.${entry.transition}`,
    entity: "referral",
    entityId: entry.referralId,
    details: { from: entry.from, to: entry.to, ...(entry.reason ? { reason: entry.reason } : {}), ...entry.details },
  });
}

// ---------------------------------------------------------------------------
// Input schemas
// ---------------------------------------------------------------------------

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const userId = z.string().trim().min(1).max(100);

export const createLeadSchema = z.object({
  productId: z.uuid(),
  /** Omit to assign automatically (see resolveDefaultProcessor). */
  processorId: userId.nullish(),
  /** Omit to record for yourself. Allowed for admin (bbc) or pemroses (self-processing). */
  referrerId: userId.nullish(),
  customerNickname: optionalText(100),
  customerPhone: optionalText(30),
  cif: optionalText(30),
  notes: optionalText(1000),
});
export type CreateLeadInput = z.input<typeof createLeadSchema>;

export const transitionSchema = z.object({
  referralId: z.uuid(),
  to: z.enum(REFERRAL_STATUSES),
  reason: optionalText(500),
  accountNumber: optionalText(30),
  cif: optionalText(30),
  applicationNumber: optionalText(50),
  productConfirmed: z.boolean().optional(),
  newProcessorId: userId.nullish(),
});
export type TransitionInput = z.input<typeof transitionSchema>;

// ---------------------------------------------------------------------------
// T1: create lead
// ---------------------------------------------------------------------------

export async function createLead(
  deps: ServiceDeps,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult<{ referralId: string }>> {
  const parsed = createLeadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, status: 400, code: "INVALID_INPUT", message: INVALID_INPUT, field: firstField(parsed.error) };
  }
  const input = parsed.data;

  try {
    return await deps.withUser(actorId, async (tx) => {
      const actor = await requireActor(tx, actorId);
      const referrerId = input.referrerId ?? actor.id;
      const processorId = input.processorId ?? (await resolveDefaultProcessor(tx, actor));
      const processor = processorId ? await loadActiveUser(tx, processorId) : null;

      const rule = checkCreateLead({
        actor,
        referrerId,
        processor,
        cif: input.cif,
        phone: input.customerPhone,
      });
      if (!rule.ok) fail(rule.status, rule.code, rule.message);

      if (referrerId !== actor.id && !(await loadActiveUser(tx, referrerId))) {
        fail(400, "INVALID_REFERRER", "Perujuk tidak ditemukan atau tidak aktif");
      }

      const phone = normalizePhone(input.customerPhone);
      if (phone !== null && !/^0\d{7,14}$/.test(phone)) fail(400, "INVALID_PHONE", "No. HP nasabah tidak valid");

      const [product] = await tx
        .select({ id: products.id })
        .from(products)
        .where(and(eq(products.id, input.productId), eq(products.active, true)));
      if (!product) fail(400, "INVALID_PRODUCT", "Produk tidak ditemukan atau tidak aktif");

      const key = customerKey({ cif: input.cif, phone })!;
      const dup = await findDuplicate(tx, key, input.productId);
      if (dup) {
        fail(409, "DUPLICATE", "Nasabah dan produk ini sudah direferralkan", {
          referrerName: dup.referrer_name,
          leadDate: dup.lead_date,
        });
      }

      const [created] = await tx
        .insert(referrals)
        .values({
          referrerId,
          processorId: processor!.id,
          createdBy: actor.id,
          productId: input.productId,
          customerNickname: input.customerNickname,
          customerPhone: input.customerPhone,
          customerPhoneNormalized: phone,
          cif: input.cif,
          customerKey: key,
          notes: input.notes,
          status: "LEAD",
        })
        .returning({ id: referrals.id });
      const referralId = created!.id;

      await writeLogs(tx, {
        referralId,
        actorId: actor.id,
        transition: "T1",
        from: null,
        to: "LEAD",
        details: referrerId !== actor.id ? { onBehalfOf: referrerId } : undefined,
      });
      return { ok: true as const, data: { referralId } };
    });
  } catch (err) {
    return toResult(err);
  }
}

// ---------------------------------------------------------------------------
// T2–T9: status transitions
// ---------------------------------------------------------------------------

type ReferralRow = typeof referrals.$inferSelect;

async function pickVerifier(tx: Tx, row: ReferralRow): Promise<string> {
  const [processor] = await tx
    .select({ positionCode: users.positionCode })
    .from(users)
    .where(eq(users.id, row.processorId));
  const routing = await tx.select().from(verifierRouting);
  const fallbacks = await tx.select().from(verifierFallbacks).orderBy(verifierFallbacks.priority);
  const positionCodes = [...new Set([...routing.map((r) => r.verifierPositionCode), ...fallbacks.map((f) => f.positionCode)])];
  const candidates = positionCodes.length
    ? await tx
        .select({ id: users.id, positionCode: users.positionCode })
        .from(users)
        .where(and(eq(users.active, true), inArray(users.positionCode, positionCodes)))
        .orderBy(users.staffCode)
    : [];
  const pick = resolveVerifier(
    { referrerId: row.referrerId, processorId: row.processorId, processorPositionCode: processor?.positionCode ?? "" },
    candidates,
    {
      routing: new Map(routing.map((r) => [r.processorPositionCode, r.verifierPositionCode])),
      fallbacks: fallbacks.map((f) => f.positionCode),
    },
  );
  return pick?.id ?? fail(409, "NO_VERIFIER", "Tidak ada verifikator yang memenuhi syarat");
}

async function rewardEntries(tx: Tx, row: ReferralRow, now: Date) {
  const rules = await tx.select().from(rewardRules).where(eq(rewardRules.productId, row.productId));
  const rule = activeRule(rules, jakartaDate(now));
  if (!rule) fail(409, "NO_REWARD_RULE", "Aturan reward untuk produk ini belum tersedia");
  const r: RewardRule = rule;
  const period = periodOf(now);

  const counts = new Map<string, number>();
  if (r.type === "BERJENJANG") {
    for (const uid of new Set([row.referrerId, row.processorId])) {
      const res = await tx.execute<{ n: number }>(
        sql`select app.verified_count(${uid}, ${row.productId}::uuid, ${period}::date) as n`,
      );
      counts.set(uid, Number(res.rows[0]?.n ?? 0));
    }
  }
  const entries = splitReward(r, row, (uid) =>
    baseValue(r, { nominal: row.nominal, verifiedCount: counts.get(uid) ?? 0 }),
  );
  return entries.map((e) => ({ ...e, referralId: row.id, ruleId: r.id, period, entryType: "HAK" as const }));
}

async function clawback(tx: Tx, row: ReferralRow, now: Date) {
  if (!row.verifiedAt) return [];
  const [product] = await tx
    .select({ retentionMonths: products.retentionMonths })
    .from(products)
    .where(eq(products.id, row.productId));
  const res = await tx.execute<{
    id: string;
    user_id: string;
    rule_id: string;
    role: "PERUJUK" | "PEMROSES";
    entry_type: "HAK" | "CLAWBACK";
    share_percent: string;
    base_value: string;
    amount: string;
  }>(sql`select * from app.referral_reward_rows(${row.id}::uuid)`);
  const entries = clawbackEntries(
    res.rows.map((x) => ({
      id: x.id,
      userId: x.user_id,
      ruleId: x.rule_id,
      role: x.role,
      entryType: x.entry_type,
      sharePercent: x.share_percent,
      baseValue: x.base_value,
      amount: x.amount,
    })),
    { verifiedAt: row.verifiedAt, cancelledAt: now, retentionMonths: product?.retentionMonths ?? 0 },
  );
  if (entries.length) {
    await tx.insert(rewardLedger).values(entries.map((e) => ({ ...e, referralId: row.id })));
  }
  return entries;
}

async function prepareBookingFields(
  tx: Tx,
  row: ReferralRow,
  input: { accountNumber: string | null; cif: string | null; applicationNumber: string | null },
  now: Date,
  options: { allowCifReplace?: boolean } = {},
): Promise<{
  set: Partial<typeof referrals.$inferInsert>;
  details: Record<string, unknown>;
}> {
  if (!options.allowCifReplace && row.cif !== null && input.cif !== null && input.cif !== row.cif) {
    fail(400, "CIF_MISMATCH", "CIF berbeda dengan yang sudah tercatat");
  }
  const nextCif = options.allowCifReplace ? input.cif : (row.cif ?? input.cif);
  const nextAccount = options.allowCifReplace ? input.accountNumber : (input.accountNumber ?? row.accountNumber);
  const nextApplication = options.allowCifReplace
    ? input.applicationNumber
    : (input.applicationNumber ?? row.applicationNumber);

  if (!nextAccount && !nextCif && !nextApplication) {
    fail(400, "BOOKING_ID_REQUIRED", "Isi minimal satu: no. rekening, CIF, atau no. aplikasi");
  }

  const verifierId = row.verifierId ?? (await pickVerifier(tx, row));
  const shouldCheckDup = nextCif !== null && nextCif !== row.cif;
  const dup = shouldCheckDup ? await findDuplicate(tx, nextCif, row.productId) : null;
  const possibleDuplicate = shouldCheckDup
    ? isPossibleDuplicateAtBooking(
        { id: row.id, productId: row.productId, cifBefore: row.cif },
        nextCif,
        dup && dup.referral_id !== row.id
          ? [{ id: dup.referral_id, customerKey: nextCif, productId: row.productId, status: "LEAD" }]
          : [],
      )
    : row.possibleDuplicate;

  const set: Partial<typeof referrals.$inferInsert> = {
    accountNumber: nextAccount,
    applicationNumber: nextApplication,
    cif: nextCif,
    bookedAt: now,
    verifierId,
    possibleDuplicate,
  };
  const details: Record<string, unknown> = { verifierId };
  if (possibleDuplicate) details.possibleDuplicate = true;
  return { set, details };
}

export interface TransitionOutput {
  referralId: string;
  transition: TransitionId;
  status: ReferralStatus;
}

export async function transitionReferral(
  deps: ServiceDeps,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult<TransitionOutput>> {
  const parsed = transitionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, status: 400, code: "INVALID_INPUT", message: INVALID_INPUT, field: firstField(parsed.error) };
  }
  const input = parsed.data;
  const rawObj = (rawInput && typeof rawInput === "object" ? rawInput : {}) as Record<string, unknown>;
  const now = (deps.now ?? (() => new Date()))();

  try {
    return await deps.withUser(actorId, async (tx) => {
      const actor = await requireActor(tx, actorId);
      // RLS hides referrals the actor may not see: answer 404, never reveal existence.
      const [row] = await tx.select().from(referrals).where(eq(referrals.id, input.referralId));
      if (!row) return fail(404, "NOT_FOUND", NOT_FOUND);

      const newProcessor =
        input.to === "LEAD" && input.newProcessorId ? await loadActiveUser(tx, input.newProcessorId) : null;

      const check = checkTransition({
        actor,
        referral: row,
        to: input.to,
        payload: { ...input, newProcessor },
      });
      if (!check.ok) return fail(check.status, check.code, check.message);
      const t = check.transition;

      const set: Partial<typeof referrals.$inferInsert> = { status: input.to, updatedAt: now };
      const details: Record<string, unknown> = {};

      switch (t) {
        case "T3":
          set.processorId = newProcessor!.id;
          details.fromProcessor = row.processorId;
          details.toProcessor = newProcessor!.id;
          break;
        case "T4":
        case "T9":
          set.cancelledAt = now;
          set.cancelReason = input.reason;
          break;
        case "T5": {
          const booking = await prepareBookingFields(tx, row, input, now);
          Object.assign(set, booking.set);
          Object.assign(details, booking.details);
          break;
        }
        case "T8": {
          const hasEditedIds =
            "accountNumber" in rawObj || "cif" in rawObj || "applicationNumber" in rawObj;
          if (hasEditedIds) {
            const merged = {
              accountNumber: "accountNumber" in rawObj ? input.accountNumber : row.accountNumber,
              cif: "cif" in rawObj ? input.cif : row.cif,
              applicationNumber: "applicationNumber" in rawObj ? input.applicationNumber : row.applicationNumber,
            };
            const booking = await prepareBookingFields(tx, row, merged, now, { allowCifReplace: true });
            Object.assign(set, booking.set);
            if (booking.set.possibleDuplicate) details.possibleDuplicate = true;
          }
          break;
        }
        case "T6":
          set.verifiedAt = now;
          break;
        default:
          break;
      }

      // Optimistic lock: the row must still be in the status we checked.
      const updated = await tx
        .update(referrals)
        .set(set)
        .where(and(eq(referrals.id, row.id), eq(referrals.status, row.status)));
      if (updated.rowCount !== 1) fail(409, "CONFLICT", "Status referral sudah berubah. Muat ulang halaman.");

      if (t === "T6" || t === "T7") {
        await tx.insert(verifications).values({
          referralId: row.id,
          verifierId: actor.id,
          result: t === "T6" ? "DISETUJUI" : "REVISI",
          reason: input.reason,
        });
      }
      if (t === "T6") {
        const entries = await rewardEntries(tx, row, now);
        await tx.insert(rewardLedger).values(entries);
        details.reward = entries.map((e) => ({ userId: e.userId, role: e.role, amount: e.amount }));
      }
      if (t === "T9") {
        const entries = await clawback(tx, row, now);
        details.clawback = entries.length > 0;
      }

      await writeLogs(tx, {
        referralId: row.id,
        actorId: actor.id,
        transition: t,
        from: row.status,
        to: input.to,
        reason: input.reason,
        details,
      });
      return { ok: true as const, data: { referralId: row.id, transition: t, status: input.to } };
    });
  } catch (err) {
    return toResult(err);
  }
}

export const takeAndBookSchema = z.object({
  referralId: z.uuid(),
  accountNumber: optionalText(30),
  cif: optionalText(30),
  applicationNumber: optionalText(50),
  productConfirmed: z.boolean(),
});
export type TakeAndBookInput = z.input<typeof takeAndBookSchema>;

/**
 * Fast-track for the assigned processor while a referral is still LEAD:
 * executes T2 (LEAD -> DIPROSES) and T5 (DIPROSES -> BOOKED) atomically in one
 * transaction, preserving both status and audit log rows.
 */
export async function takeAndBookReferral(
  deps: ServiceDeps,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult<TransitionOutput>> {
  const parsed = takeAndBookSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, status: 400, code: "INVALID_INPUT", message: INVALID_INPUT, field: firstField(parsed.error) };
  }
  const input = parsed.data;
  const now = (deps.now ?? (() => new Date()))();

  try {
    return await deps.withUser(actorId, async (tx) => {
      const actor = await requireActor(tx, actorId);
      const [row] = await tx.select().from(referrals).where(eq(referrals.id, input.referralId));
      if (!row) return fail(404, "NOT_FOUND", NOT_FOUND);

      const t2 = checkTransition({ actor, referral: row, to: "DIPROSES" });
      if (!t2.ok) return fail(t2.status, t2.code, t2.message);

      const t5 = checkTransition({
        actor,
        referral: { ...row, status: "DIPROSES" },
        to: "BOOKED",
        payload: input,
      });
      if (!t5.ok) return fail(t5.status, t5.code, t5.message);

      const booking = await prepareBookingFields(tx, row, input, now);

      const took = await tx
        .update(referrals)
        .set({ status: "DIPROSES", updatedAt: now })
        .where(and(eq(referrals.id, row.id), eq(referrals.status, "LEAD")));
      if (took.rowCount !== 1) fail(409, "CONFLICT", "Status referral sudah berubah. Muat ulang halaman.");

      await writeLogs(tx, {
        referralId: row.id,
        actorId: actor.id,
        transition: "T2",
        from: "LEAD",
        to: "DIPROSES",
      });

      const booked = await tx
        .update(referrals)
        .set({ ...booking.set, status: "BOOKED", updatedAt: now })
        .where(and(eq(referrals.id, row.id), eq(referrals.status, "DIPROSES")));
      if (booked.rowCount !== 1) fail(409, "CONFLICT", "Status referral sudah berubah. Muat ulang halaman.");

      await writeLogs(tx, {
        referralId: row.id,
        actorId: actor.id,
        transition: "T5",
        from: "DIPROSES",
        to: "BOOKED",
        details: booking.details,
      });

      return { ok: true as const, data: { referralId: row.id, transition: "T5", status: "BOOKED" } };
    });
  } catch (err) {
    return toResult(err);
  }
}

// ---------------------------------------------------------------------------
// Ajukan sengketa (duplicate found at T1)
// ---------------------------------------------------------------------------

export const fileDisputeSchema = z.object({
  productId: z.uuid(),
  customerPhone: optionalText(30),
  cif: optionalText(30),
  reason: z.string().trim().min(1).max(500),
});
export type FileDisputeInput = z.input<typeof fileDisputeSchema>;

/**
 * File a dispute against the active referral that blocked a new lead. The
 * contested referral is found again on the server from the customer key and
 * product: the client never sends (or learns) its id.
 */
export async function fileDispute(
  deps: ServiceDeps,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult<{ disputeId: string }>> {
  const parsed = fileDisputeSchema.safeParse(rawInput);
  if (!parsed.success) {
    const reasonMissing = parsed.error.issues.some((i) => i.path[0] === "reason");
    return reasonMissing
      ? { ok: false, status: 400, code: "REASON_REQUIRED", message: "Alasan wajib diisi", field: "reason" }
      : { ok: false, status: 400, code: "INVALID_INPUT", message: INVALID_INPUT, field: firstField(parsed.error) };
  }
  const input = parsed.data;

  try {
    return await deps.withUser(actorId, async (tx) => {
      const actor = await requireActor(tx, actorId);
      const key = customerKey({ cif: input.cif, phone: normalizePhone(input.customerPhone) });
      if (!key) fail(400, "CUSTOMER_ID_REQUIRED", "Isi CIF atau no. HP nasabah");

      const dup = await findDuplicate(tx, key, input.productId);
      if (!dup) fail(404, "NO_DUPLICATE", "Tidak ada referral aktif untuk nasabah dan produk ini");

      // Visible only if the actor is a party; a referrer cannot contest their own referral.
      const [own] = await tx
        .select({ id: referrals.id })
        .from(referrals)
        .where(and(eq(referrals.id, dup.referral_id), eq(referrals.referrerId, actor.id)));
      if (own) fail(400, "OWN_REFERRAL", "Referral ini sudah tercatat atas nama Anda");

      const [open] = await tx
        .select({ id: disputes.id })
        .from(disputes)
        .where(
          and(
            eq(disputes.referralId, dup.referral_id),
            eq(disputes.claimantId, actor.id),
            eq(disputes.status, "TERBUKA"),
          ),
        );
      if (open) fail(409, "DISPUTE_EXISTS", "Anda sudah mengajukan sengketa untuk referral ini");

      const [created] = await tx
        .insert(disputes)
        .values({ referralId: dup.referral_id, claimantId: actor.id, reason: input.reason })
        .returning({ id: disputes.id });
      const disputeId = created!.id;

      await tx.insert(auditLogs).values({
        userId: actor.id,
        action: "dispute.create",
        entity: "dispute",
        entityId: disputeId,
        details: { referralId: dup.referral_id },
      });
      return { ok: true as const, data: { disputeId } };
    });
  } catch (err) {
    return toResult(err);
  }
}

// ---------------------------------------------------------------------------
// Branch Manager: putus sengketa, alihkan verifikator (T11)
// ---------------------------------------------------------------------------

export const decideDisputeSchema = z.object({
  disputeId: z.uuid(),
  decision: z.enum(DISPUTE_DECISIONS),
  note: z.string().trim().min(1).max(500),
});

/**
 * Decide an open dispute. "Pindahkan ke pengaju" replaces the referral's
 * referrer_id with the claimant. Both rows change in one transaction, with an
 * audit_logs row; referral status does not change, so no status log is written.
 */
export async function decideDispute(
  deps: ServiceDeps,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult<{ disputeId: string; decision: DisputeDecision }>> {
  const parsed = decideDisputeSchema.safeParse(rawInput);
  if (!parsed.success) {
    const noteMissing = parsed.error.issues.some((i) => i.path[0] === "note");
    return noteMissing
      ? { ok: false, status: 400, code: "REASON_REQUIRED", message: "Catatan keputusan wajib diisi", field: "note" }
      : { ok: false, status: 400, code: "INVALID_INPUT", message: INVALID_INPUT, field: firstField(parsed.error) };
  }
  const input = parsed.data;
  const now = (deps.now ?? (() => new Date()))();

  try {
    return await deps.withUser(actorId, async (tx) => {
      const actor = await requireActor(tx, actorId);
      if (!actor.roles.includes("branch_manager")) fail(403, "FORBIDDEN", "Anda tidak berhak melakukan aksi ini");

      const [dispute] = await tx.select().from(disputes).where(eq(disputes.id, input.disputeId));
      if (!dispute) fail(404, "NOT_FOUND", "Sengketa tidak ditemukan");
      const [row] = await tx.select().from(referrals).where(eq(referrals.id, dispute.referralId));
      if (!row) fail(404, "NOT_FOUND", NOT_FOUND);
      const claimant = await loadActiveUser(tx, dispute.claimantId);

      const check = checkDisputeDecision({
        actor,
        dispute,
        referral: row,
        decision: input.decision,
        claimantActive: claimant !== null,
      });
      if (!check.ok) fail(check.status, check.code, check.message);

      const closed = await tx
        .update(disputes)
        .set({ status: input.decision, decisionNote: input.note, decidedBy: actor.id, decidedAt: now })
        .where(and(eq(disputes.id, dispute.id), eq(disputes.status, "TERBUKA")));
      if (closed.rowCount !== 1) fail(409, "CONFLICT", "Sengketa sudah berubah. Muat ulang halaman.");

      const details: Record<string, unknown> = { referralId: row.id, decision: input.decision, note: input.note };
      if (input.decision === "DIPINDAH_KE_PENGAJU") {
        const moved = await tx
          .update(referrals)
          .set({ referrerId: dispute.claimantId, updatedAt: now })
          .where(
            and(eq(referrals.id, row.id), eq(referrals.status, row.status), eq(referrals.referrerId, row.referrerId)),
          );
        if (moved.rowCount !== 1) fail(409, "CONFLICT", "Referral sudah berubah. Muat ulang halaman.");
        details.fromReferrer = row.referrerId;
        details.toReferrer = dispute.claimantId;
        await tx.insert(auditLogs).values({
          userId: actor.id,
          action: "referral.referrer_change",
          entity: "referral",
          entityId: row.id,
          details: { from: row.referrerId, to: dispute.claimantId, disputeId: dispute.id },
        });
      }

      await tx.insert(auditLogs).values({
        userId: actor.id,
        action: "dispute.decide",
        entity: "dispute",
        entityId: dispute.id,
        details,
      });
      return { ok: true as const, data: { disputeId: dispute.id, decision: input.decision } };
    });
  } catch (err) {
    return toResult(err);
  }
}

export const reassignVerifierSchema = z.object({
  referralId: z.uuid(),
  verifierId: z.string().trim().min(1).max(100),
  reason: z.string().trim().min(1).max(500),
});

/** Move a BOOKED referral to another eligible verifier (Branch Manager only). */
export async function reassignVerifier(
  deps: ServiceDeps,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult<{ referralId: string; verifierId: string }>> {
  const parsed = reassignVerifierSchema.safeParse(rawInput);
  if (!parsed.success) {
    const reasonMissing = parsed.error.issues.some((i) => i.path[0] === "reason");
    return reasonMissing
      ? { ok: false, status: 400, code: "REASON_REQUIRED", message: "Alasan wajib diisi", field: "reason" }
      : { ok: false, status: 400, code: "INVALID_INPUT", message: INVALID_INPUT, field: firstField(parsed.error) };
  }
  const input = parsed.data;
  const now = (deps.now ?? (() => new Date()))();

  try {
    return await deps.withUser(actorId, async (tx) => {
      const actor = await requireActor(tx, actorId);
      if (!actor.roles.includes("branch_manager")) fail(403, "FORBIDDEN", "Anda tidak berhak melakukan aksi ini");

      const [row] = await tx.select().from(referrals).where(eq(referrals.id, input.referralId));
      if (!row) fail(404, "NOT_FOUND", NOT_FOUND);
      const candidate = await loadActiveUser(tx, input.verifierId);

      const check = checkVerifierReassign({ actor, referral: row, candidate });
      if (!check.ok) fail(check.status, check.code, check.message);

      const updated = await tx
        .update(referrals)
        .set({ verifierId: candidate!.id, updatedAt: now })
        .where(
          and(
            eq(referrals.id, row.id),
            eq(referrals.status, "BOOKED"),
            row.verifierId === null ? sql`${referrals.verifierId} is null` : eq(referrals.verifierId, row.verifierId),
          ),
        );
      if (updated.rowCount !== 1) fail(409, "CONFLICT", "Referral sudah berubah. Muat ulang halaman.");

      await tx.insert(auditLogs).values({
        userId: actor.id,
        action: "referral.verifier_reassign",
        entity: "referral",
        entityId: row.id,
        details: { from: row.verifierId, to: candidate!.id, reason: input.reason },
      });
      return { ok: true as const, data: { referralId: row.id, verifierId: candidate!.id } };
    });
  } catch (err) {
    return toResult(err);
  }
}
