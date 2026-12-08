/**
 * Admin screens (T12): users, products, app configuration and the audit log.
 *
 * Every read and write runs in withUser() as the session user, so RLS applies
 * (only bbc may write users, products, reward_rules and app_config). Each
 * function also checks the role itself, so a missed page guard still returns
 * 403 or nothing. Every write adds an audit_logs row in the same transaction.
 *
 * Passwords go through CredentialStore (Better Auth, branchx_auth role); the
 * app role never sees password hashes. No Next.js imports, so tests call
 * these functions directly.
 */
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, lt } from "drizzle-orm";
import { z } from "zod";
import type { Tx, WithUser } from "@/db/client";
import {
  appConfig,
  auditLogs,
  positionRoles,
  positions,
  products,
  rewardRules,
  users,
  verifierFallbacks,
  verifierRouting,
} from "@/db/schema";
import { checkUserEdit, normalizeEmail, planConfigUpdate } from "@/domain/admin";
import type { AppRole } from "@/domain/referral";
import type { CredentialStore } from "@/lib/auth/credentials";
import { jakartaDate } from "@/lib/dates";
import { rolesOf } from "@/server/referrals/queries";
import { ActionError, fail, toResult, type ActionResult } from "@/server/referrals/service";

export interface AdminDeps {
  withUser: WithUser;
  /** Needed only by createUser and resetPassword. */
  credentials?: CredentialStore;
  now?: () => Date;
}

const FORBIDDEN = "Anda tidak berhak melakukan aksi ini";
const INVALID_INPUT = "Data yang dikirim tidak valid";
const CHANGED = "Data sudah berubah. Muat ulang halaman.";

function pgCode(err: unknown): string | undefined {
  const e = err as { code?: unknown; cause?: { code?: unknown } };
  const code = e.cause?.code ?? e.code;
  return typeof code === "string" ? code : undefined;
}

/** Like toResult, but with admin wording for unique violations. */
function adminResult(err: unknown, uniqueMessage: string): ActionResult<never> {
  if (!(err instanceof ActionError) && pgCode(err) === "23505") {
    return { ok: false, status: 409, code: "ALREADY_EXISTS", message: uniqueMessage };
  }
  return toResult(err);
}

function invalid(error: z.ZodError, messages: Record<string, string> = {}): ActionResult<never> {
  const field = error.issues[0]?.path[0];
  const message = typeof field === "string" && messages[field] ? messages[field] : INVALID_INPUT;
  return { ok: false, status: 400, code: "INVALID_INPUT", message, ...(typeof field === "string" ? { field } : {}) };
}

async function requireRole(tx: Tx, userId: string, allowed: readonly AppRole[]): Promise<AppRole[]> {
  const roles = await rolesOf(tx, userId);
  if (!allowed.some((r) => roles.includes(r))) fail(403, "FORBIDDEN", FORBIDDEN);
  return roles;
}

async function isAllowed(tx: Tx, userId: string, allowed: readonly AppRole[]): Promise<boolean> {
  const roles = await rolesOf(tx, userId);
  return allowed.some((r) => roles.includes(r));
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export interface PositionOption {
  code: string;
  name: string;
  roles: AppRole[];
}

export interface AdminUserRow {
  id: string;
  staffCode: string;
  name: string;
  email: string;
  positionCode: string;
  positionName: string;
  employmentStatus: "ORGANIK" | "NON_ORGANIK";
  active: boolean;
}

async function loadPositions(tx: Tx): Promise<PositionOption[]> {
  const rows = await tx
    .select({ code: positions.code, name: positions.name, role: positionRoles.role })
    .from(positions)
    .leftJoin(positionRoles, eq(positionRoles.positionCode, positions.code))
    .orderBy(asc(positions.name), asc(positionRoles.role));
  const byCode = new Map<string, PositionOption>();
  for (const r of rows) {
    const p = byCode.get(r.code) ?? { code: r.code, name: r.name, roles: [] };
    if (r.role) p.roles.push(r.role);
    byCode.set(r.code, p);
  }
  return [...byCode.values()];
}

/** Users and positions for /admin/user (bbc only), or null. */
export async function listUsers(
  withUser: WithUser,
  actorId: string,
): Promise<{ users: AdminUserRow[]; positions: PositionOption[] } | null> {
  return withUser(actorId, async (tx) => {
    if (!(await isAllowed(tx, actorId, ["bbc"]))) return null;
    const rows = await tx
      .select({
        id: users.id,
        staffCode: users.staffCode,
        name: users.name,
        email: users.email,
        positionCode: users.positionCode,
        positionName: positions.name,
        employmentStatus: users.employmentStatus,
        active: users.active,
      })
      .from(users)
      .innerJoin(positions, eq(positions.code, users.positionCode))
      .orderBy(desc(users.active), asc(users.name));
    return { users: rows, positions: await loadPositions(tx) };
  });
}

const password = z.string().min(8).max(128);
const userFields = {
  name: z.string().trim().min(1).max(100),
  positionCode: z.string().trim().min(1).max(50),
  employmentStatus: z.enum(["ORGANIK", "NON_ORGANIK"]),
};

export const createUserSchema = z.object({
  staffCode: z.string().trim().min(1).max(50),
  email: z.string().transform(normalizeEmail).pipe(z.email().max(200)),
  password,
  ...userFields,
});

const USER_MESSAGES = {
  staffCode: "Kode personel wajib diisi",
  name: "Nama wajib diisi",
  email: "Email tidak valid",
  password: "Password minimal 8 karakter",
  positionCode: "Pilih jabatan",
};

async function requirePosition(tx: Tx, code: string): Promise<void> {
  const [p] = await tx.select({ code: positions.code }).from(positions).where(eq(positions.code, code));
  if (!p) fail(400, "INVALID_INPUT", "Jabatan tidak dikenal");
}

/**
 * Create a staff account with an initial password. The users row and its
 * audit row commit first (the credential row references users.id and lives
 * on another connection); then the password is stored.
 */
export async function createUser(
  deps: AdminDeps,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult<{ userId: string }>> {
  const parsed = createUserSchema.safeParse(rawInput);
  if (!parsed.success) return invalid(parsed.error, USER_MESSAGES);
  const input = parsed.data;
  if (!deps.credentials) throw new Error("createUser: credentials store is required");

  let userId: string;
  try {
    userId = await deps.withUser(actorId, async (tx) => {
      await requireRole(tx, actorId, ["bbc"]);
      await requirePosition(tx, input.positionCode);
      const id = randomUUID();
      await tx.insert(users).values({
        id,
        staffCode: input.staffCode,
        name: input.name,
        email: input.email,
        positionCode: input.positionCode,
        employmentStatus: input.employmentStatus,
        active: true,
      });
      await tx.insert(auditLogs).values({
        userId: actorId,
        action: "user.create",
        entity: "user",
        entityId: id,
        details: { staffCode: input.staffCode, positionCode: input.positionCode },
      });
      return id;
    });
  } catch (err) {
    return adminResult(err, "Email atau kode personel sudah dipakai");
  }

  try {
    await deps.credentials.setPassword(userId, input.password);
  } catch (err) {
    console.error("admin: set initial password failed", err);
    return {
      ok: false,
      status: 500,
      code: "PASSWORD_NOT_SET",
      message: "Personel sudah dibuat, tetapi password gagal disimpan. Atur ulang password dari daftar personel.",
    };
  }
  return { ok: true, data: { userId } };
}

export const updateUserSchema = z.object({
  userId: z.string().trim().min(1).max(100),
  active: z.boolean(),
  ...userFields,
});

/** Edit name, position, employment status or active flag. Email and staff code stay fixed. */
export async function updateUser(
  deps: AdminDeps,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult<{ userId: string }>> {
  const parsed = updateUserSchema.safeParse(rawInput);
  if (!parsed.success) return invalid(parsed.error, USER_MESSAGES);
  const input = parsed.data;
  const now = (deps.now ?? (() => new Date()))();

  try {
    return await deps.withUser(actorId, async (tx) => {
      await requireRole(tx, actorId, ["bbc"]);
      const [row] = await tx.select().from(users).where(eq(users.id, input.userId));
      if (!row) fail(404, "NOT_FOUND", "Personel tidak ditemukan");
      await requirePosition(tx, input.positionCode);

      const check = checkUserEdit({ actorId, targetId: row.id, current: row, next: input });
      if (!check.ok) fail(409, "SELF_LOCKOUT", check.message);

      const changes: Record<string, { from: unknown; to: unknown }> = {};
      for (const k of ["name", "positionCode", "employmentStatus", "active"] as const) {
        if (row[k] !== input[k]) changes[k] = { from: row[k], to: input[k] };
      }
      if (Object.keys(changes).length === 0) return { ok: true as const, data: { userId: row.id } };

      const updated = await tx
        .update(users)
        .set({
          name: input.name,
          positionCode: input.positionCode,
          employmentStatus: input.employmentStatus,
          active: input.active,
          updatedAt: now,
        })
        .where(eq(users.id, row.id));
      if (updated.rowCount !== 1) fail(409, "CONFLICT", CHANGED);

      await tx.insert(auditLogs).values({
        userId: actorId,
        action: "user.update",
        entity: "user",
        entityId: row.id,
        details: changes,
      });
      return { ok: true as const, data: { userId: row.id } };
    });
  } catch (err) {
    return toResult(err);
  }
}

export const resetPasswordSchema = z.object({
  userId: z.string().trim().min(1).max(100),
  password,
});

/**
 * Set a new password and end the user's sessions. The password is written
 * inside the transaction callback, so if it fails the audit row rolls back.
 */
export async function resetPassword(
  deps: AdminDeps,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult<{ userId: string }>> {
  const parsed = resetPasswordSchema.safeParse(rawInput);
  if (!parsed.success) return invalid(parsed.error, USER_MESSAGES);
  const input = parsed.data;
  const credentials = deps.credentials;
  if (!credentials) throw new Error("resetPassword: credentials store is required");

  try {
    return await deps.withUser(actorId, async (tx) => {
      await requireRole(tx, actorId, ["bbc"]);
      const [row] = await tx.select({ id: users.id }).from(users).where(eq(users.id, input.userId));
      if (!row) fail(404, "NOT_FOUND", "Personel tidak ditemukan");
      await tx.insert(auditLogs).values({
        userId: actorId,
        action: "user.password_reset",
        entity: "user",
        entityId: row.id,
      });
      await credentials.setPassword(row.id, input.password);
      return { ok: true as const, data: { userId: row.id } };
    });
  } catch (err) {
    return toResult(err);
  }
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export interface AdminProductRow {
  id: string;
  name: string;
  category: string;
  retentionMonths: number;
  active: boolean;
}

async function configNumber(tx: Tx, key: string, fallback: number): Promise<number> {
  const [row] = await tx.select({ value: appConfig.value }).from(appConfig).where(eq(appConfig.key, key));
  const n = Number(row?.value);
  return Number.isFinite(n) ? n : fallback;
}

/** Products for /admin/produk (bbc only), or null. */
export async function listProducts(
  withUser: WithUser,
  actorId: string,
): Promise<{ products: AdminProductRow[]; defaultRetentionMonths: number } | null> {
  return withUser(actorId, async (tx) => {
    if (!(await isAllowed(tx, actorId, ["bbc"]))) return null;
    const rows = await tx
      .select({
        id: products.id,
        name: products.name,
        category: products.category,
        retentionMonths: products.retentionMonths,
        active: products.active,
      })
      .from(products)
      .orderBy(desc(products.active), asc(products.name));
    return { products: rows, defaultRetentionMonths: await configNumber(tx, "default_retention_months", 3) };
  });
}

const productFields = {
  name: z.string().trim().min(1).max(100),
  category: z.string().trim().min(1).max(100),
  retentionMonths: z.coerce.number().int().min(0).max(120),
};
const PRODUCT_MESSAGES = {
  name: "Nama produk wajib diisi",
  category: "Kategori wajib diisi",
  retentionMonths: "Masa retensi 0–120 bulan",
};

export const createProductSchema = z.object(productFields);

/**
 * Add a product. It gets a starting reward rule from the defaults in
 * app_config (points and shares), effective today, so T6 can compute a reward.
 */
export async function createProduct(
  deps: AdminDeps,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult<{ productId: string }>> {
  const parsed = createProductSchema.safeParse(rawInput);
  if (!parsed.success) return invalid(parsed.error, PRODUCT_MESSAGES);
  const input = parsed.data;
  const now = (deps.now ?? (() => new Date()))();

  try {
    return await deps.withUser(actorId, async (tx) => {
      await requireRole(tx, actorId, ["bbc"]);
      const [product] = await tx
        .insert(products)
        .values({ name: input.name, category: input.category, retentionMonths: input.retentionMonths })
        .returning({ id: products.id });
      const points = await configNumber(tx, "default_reward_points", 10);
      const referrerShare = await configNumber(tx, "default_referrer_share", 50);
      const [rule] = await tx
        .insert(rewardRules)
        .values({
          productId: product!.id,
          type: "POIN",
          value: String(points),
          referrerShare: String(referrerShare),
          processorShare: String(100 - referrerShare),
          effectiveFrom: jakartaDate(now),
          createdBy: actorId,
        })
        .returning({ id: rewardRules.id });
      await tx.insert(auditLogs).values({
        userId: actorId,
        action: "product.create",
        entity: "product",
        entityId: product!.id,
        details: { ...input, ruleId: rule!.id, points, referrerShare },
      });
      return { ok: true as const, data: { productId: product!.id } };
    });
  } catch (err) {
    return adminResult(err, "Nama produk sudah dipakai");
  }
}

export const updateProductSchema = z.object({
  productId: z.uuid(),
  active: z.boolean(),
  ...productFields,
});

export async function updateProduct(
  deps: AdminDeps,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult<{ productId: string }>> {
  const parsed = updateProductSchema.safeParse(rawInput);
  if (!parsed.success) return invalid(parsed.error, PRODUCT_MESSAGES);
  const input = parsed.data;
  const now = (deps.now ?? (() => new Date()))();

  try {
    return await deps.withUser(actorId, async (tx) => {
      await requireRole(tx, actorId, ["bbc"]);
      const [row] = await tx.select().from(products).where(eq(products.id, input.productId));
      if (!row) fail(404, "NOT_FOUND", "Produk tidak ditemukan");

      const changes: Record<string, { from: unknown; to: unknown }> = {};
      for (const k of ["name", "category", "retentionMonths", "active"] as const) {
        if (row[k] !== input[k]) changes[k] = { from: row[k], to: input[k] };
      }
      if (Object.keys(changes).length === 0) return { ok: true as const, data: { productId: row.id } };

      const updated = await tx
        .update(products)
        .set({
          name: input.name,
          category: input.category,
          retentionMonths: input.retentionMonths,
          active: input.active,
          updatedAt: now,
        })
        .where(eq(products.id, row.id));
      if (updated.rowCount !== 1) fail(409, "CONFLICT", CHANGED);

      await tx.insert(auditLogs).values({
        userId: actorId,
        action: "product.update",
        entity: "product",
        entityId: row.id,
        details: changes,
      });
      return { ok: true as const, data: { productId: row.id } };
    });
  } catch (err) {
    return adminResult(err, "Nama produk sudah dipakai");
  }
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export interface AdminConfig {
  settings: Array<{ key: string; value: unknown; description: string | null }>;
  positions: PositionOption[];
  routing: Array<{ processorPosition: string; verifierPosition: string }>;
  fallbacks: Array<{ priority: number; position: string }>;
}

/** /admin/konfigurasi (bbc only), or null. Position roles and routing are read-only here. */
export async function getConfig(withUser: WithUser, actorId: string): Promise<AdminConfig | null> {
  return withUser(actorId, async (tx) => {
    if (!(await isAllowed(tx, actorId, ["bbc"]))) return null;
    const settings = await tx
      .select({ key: appConfig.key, value: appConfig.value, description: appConfig.description })
      .from(appConfig)
      .orderBy(asc(appConfig.key));
    const allPositions = await loadPositions(tx);
    const nameOf = (code: string) => allPositions.find((p) => p.code === code)?.name ?? code;
    const routing = (await tx.select().from(verifierRouting).orderBy(asc(verifierRouting.processorPositionCode))).map(
      (r) => ({ processorPosition: nameOf(r.processorPositionCode), verifierPosition: nameOf(r.verifierPositionCode) }),
    );
    const fallbacks = (await tx.select().from(verifierFallbacks).orderBy(asc(verifierFallbacks.priority))).map((f) => ({
      priority: f.priority,
      position: nameOf(f.positionCode),
    }));
    return { settings, positions: allPositions, routing, fallbacks };
  });
}

export const updateConfigSchema = z.object({
  key: z.string().trim().min(1).max(100),
  value: z.unknown(),
});

/** Change one app_config value (whitelisted keys only, see domain/admin). */
export async function updateConfig(
  deps: AdminDeps,
  actorId: string,
  rawInput: unknown,
): Promise<ActionResult<{ keys: string[] }>> {
  const parsed = updateConfigSchema.safeParse(rawInput);
  if (!parsed.success) return invalid(parsed.error);
  const plan = planConfigUpdate(parsed.data.key, parsed.data.value);
  const now = (deps.now ?? (() => new Date()))();

  try {
    return await deps.withUser(actorId, async (tx) => {
      await requireRole(tx, actorId, ["bbc"]);
      if (!plan.ok) fail(400, "INVALID_INPUT", plan.message);
      for (const { key, value } of plan.values) {
        const [before] = await tx.select({ value: appConfig.value }).from(appConfig).where(eq(appConfig.key, key));
        if (!before) fail(404, "NOT_FOUND", "Konfigurasi tidak ditemukan");
        await tx.update(appConfig).set({ value, updatedAt: now }).where(eq(appConfig.key, key));
        await tx.insert(auditLogs).values({
          userId: actorId,
          action: "config.update",
          entity: "app_config",
          entityId: key,
          details: { from: before.value, to: value },
        });
      }
      return { ok: true as const, data: { keys: plan.values.map((v) => v.key) } };
    });
  } catch (err) {
    return toResult(err);
  }
}

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------

export const AUDIT_LIMIT = 200;

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const auditFilterSchema = z.object({
  userId: z.string().trim().min(1).max(100).optional().catch(undefined),
  action: z.string().trim().min(1).max(100).optional().catch(undefined),
  from: dateString.optional().catch(undefined),
  to: dateString.optional().catch(undefined),
  /** 1-based page of AUDIT_LIMIT rows. */
  page: z.coerce.number().int().min(1).max(1000).optional().catch(undefined),
});
export type AuditFilter = z.infer<typeof auditFilterSchema>;

export interface AuditRow {
  id: string;
  createdAt: Date;
  userName: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  details: unknown;
}

export interface AuditPage {
  rows: AuditRow[];
  /** True when more rows match than AUDIT_LIMIT. */
  truncated: boolean;
  users: Array<{ id: string; name: string }>;
  actions: string[];
}

/** Start of a Jakarta calendar day as an instant. */
function jakartaStart(day: string): Date {
  return new Date(`${day}T00:00:00+07:00`);
}

/** Audit log for bbc and branch_manager, newest first; null for anyone else. */
export async function listAuditLogs(withUser: WithUser, actorId: string, rawFilter: unknown): Promise<AuditPage | null> {
  const filter = auditFilterSchema.parse(rawFilter ?? {});
  return withUser(actorId, async (tx) => {
    if (!(await isAllowed(tx, actorId, ["bbc", "branch_manager"]))) return null;

    const where = [];
    if (filter.userId) where.push(eq(auditLogs.userId, filter.userId));
    if (filter.action) where.push(eq(auditLogs.action, filter.action));
    if (filter.from) where.push(gte(auditLogs.createdAt, jakartaStart(filter.from)));
    if (filter.to) {
      const end = jakartaStart(filter.to);
      end.setUTCDate(end.getUTCDate() + 1);
      where.push(lt(auditLogs.createdAt, end));
    }

    const rows = await tx
      .select({
        id: auditLogs.id,
        createdAt: auditLogs.createdAt,
        userName: users.name,
        action: auditLogs.action,
        entity: auditLogs.entity,
        entityId: auditLogs.entityId,
        details: auditLogs.details,
      })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.userId))
      .where(where.length ? and(...where) : undefined)
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(AUDIT_LIMIT + 1)
      .offset(((filter.page ?? 1) - 1) * AUDIT_LIMIT);

    const actions = (
      await tx.selectDistinct({ action: auditLogs.action }).from(auditLogs).orderBy(asc(auditLogs.action))
    ).map((a) => a.action);
    const people = await tx.select({ id: users.id, name: users.name }).from(users).orderBy(asc(users.name));

    return {
      rows: rows.slice(0, AUDIT_LIMIT),
      truncated: rows.length > AUDIT_LIMIT,
      users: people,
      actions,
    };
  });
}
