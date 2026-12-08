/**
 * T12: admin screens against a real Postgres database as the app role with
 * RLS, plus Better Auth on the branchx_auth role. Actions are called
 * directly (as a "direct request"), not through the UI.
 *
 * Done when: BBC can add a new user and log in as that user.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuth, type Auth } from "@/lib/auth/create-auth";
import { credentialStore } from "@/lib/auth/credentials";
import { loadUser } from "@/lib/auth/user";
import {
  createProduct,
  createUser,
  getConfig,
  AUDIT_LIMIT,
  listAuditLogs,
  listProducts,
  listUsers,
  resetPassword,
  updateConfig,
  updateProduct,
  updateUser,
  type AdminDeps,
} from "@/server/admin/service";
import { createTestDb, type TestDb } from "../helpers/test-db";
import { insertFixtures, PRODUCT_ID, U } from "../helpers/fixtures";

const PASSWORD = "password-baru-123";
let t: TestDb;
let auth: Auth;
let deps: AdminDeps;

beforeAll(async () => {
  t = await createTestDb();
  await insertFixtures(t.owner);
  auth = createAuth({ db: t.authDb, secret: "x".repeat(32), baseURL: "http://localhost:3000" });
  deps = { withUser: t.withUser, credentials: credentialStore(auth), now: () => new Date("2026-12-07T03:00:00Z") };
}, 60_000);

afterAll(async () => {
  await t?.drop();
});

/** Drizzle wraps driver errors; return the underlying Postgres message. */
async function pgErrorOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    const cause = (err as { cause?: { message?: string } }).cause;
    return cause?.message ?? (err as Error).message;
  }
  throw new Error("expected the query to fail");
}

const signIn = (email: string, password: string) =>
  auth.api.signInEmail({ body: { email, password }, asResponse: true });

const audit = async (action: string, entityId: string) =>
  (await t.owner.query(`select user_id, details from audit_logs where action = $1 and entity_id = $2`, [action, entityId]))
    .rows;

const newUser = (n: string) => ({
  staffCode: `T12-${n}`,
  name: `OB ${n}`,
  email: `ob-${n}@branchx.test`,
  positionCode: "OB",
  employmentStatus: "NON_ORGANIK",
  password: PASSWORD,
});

describe("users", () => {
  it("T12 done: BBC adds a new user, who can then log in with the given password", async () => {
    const res = await createUser(deps, U.bbc, { ...newUser("a"), email: "  OB-A@BranchX.test " });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const id = res.data.userId;

    const login = await signIn("ob-a@branchx.test", PASSWORD);
    expect(login.status).toBe(200);
    const token = login.headers.get("set-cookie")?.match(/branchx\.session_token=([^;]+)/)?.[1];
    const session = await auth.api.getSession({ headers: new Headers({ cookie: `branchx.session_token=${token}` }) });
    expect(session?.user.id).toBe(id);

    const me = await loadUser(t.withUser, id);
    expect(me).toMatchObject({ name: "OB a", roles: ["perujuk"] });

    const rows = await audit("user.create", id);
    expect(rows).toEqual([{ user_id: U.bbc, details: { staffCode: "T12-a", positionCode: "OB" } }]);
  });

  it("a validation error names the invalid field, so the form can show it there", async () => {
    const res = await createUser(deps, U.bbc, { ...newUser("field"), name: "" });
    expect(res).toMatchObject({ ok: false, status: 400, code: "INVALID_INPUT", field: "name", message: "Nama wajib diisi" });
  });

  it("the app role cannot read password hashes", async () => {
    await expect(t.app.query(`select password from auth_accounts`)).rejects.toThrow(/permission denied/);
  });

  it.each([
    ["branch_manager", U.bm],
    ["pemroses", U.csr1],
    ["verifikator", U.bos],
    ["perujuk", U.security1],
  ])("%s cannot create users (403)", async (_role, actor) => {
    const res = await createUser(deps, actor, newUser(`x-${actor}`));
    expect(res).toMatchObject({ ok: false, status: 403 });
    const { rows } = await t.owner.query(`select 1 from users where staff_code = $1`, [`T12-x-${actor}`]);
    expect(rows).toHaveLength(0);
  });

  it("RLS blocks a direct users insert by a non-bbc user", async () => {
    const msg = await pgErrorOf(
      t.withUser(U.bm, (tx) =>
        tx.execute(`insert into users (id, staff_code, name, email, position_code) values ('z', 'Z', 'Z', 'z@branchx.test', 'BM')`),
      ),
    );
    expect(msg).toMatch(/row-level security/);
  });

  it("rejects a duplicate email or staff code with 409", async () => {
    const res = await createUser(deps, U.bbc, { ...newUser("dup"), email: "bm@branchx.test" });
    expect(res).toMatchObject({ ok: false, status: 409, message: "Email atau kode personel sudah dipakai" });
  });

  it("rejects a short password and an unknown position", async () => {
    expect(await createUser(deps, U.bbc, { ...newUser("p"), password: "short" })).toMatchObject({
      ok: false,
      status: 400,
      message: "Password minimal 8 karakter",
    });
    expect(await createUser(deps, U.bbc, { ...newUser("q"), positionCode: "CEO" })).toMatchObject({
      ok: false,
      status: 400,
    });
  });

  it("deactivating a user blocks login; reactivating restores it", async () => {
    const created = await createUser(deps, U.bbc, newUser("d"));
    if (!created.ok) throw new Error(created.message);
    const id = created.data.userId;
    const base = { userId: id, name: "OB d", positionCode: "OB", employmentStatus: "NON_ORGANIK" };

    expect((await updateUser(deps, U.bbc, { ...base, active: false })).ok).toBe(true);
    expect((await signIn("ob-d@branchx.test", PASSWORD)).status).toBe(401);
    expect(await audit("user.update", id)).toEqual([
      { user_id: U.bbc, details: { active: { from: true, to: false } } },
    ]);

    expect((await updateUser(deps, U.bbc, { ...base, active: true })).ok).toBe(true);
    expect((await signIn("ob-d@branchx.test", PASSWORD)).status).toBe(200);
  });

  it("changing position changes the user's roles", async () => {
    const created = await createUser(deps, U.bbc, newUser("e"));
    if (!created.ok) throw new Error(created.message);
    const id = created.data.userId;
    const res = await updateUser(deps, U.bbc, {
      userId: id,
      name: "CSR baru",
      positionCode: "CSR",
      employmentStatus: "ORGANIK",
      active: true,
    });
    expect(res.ok).toBe(true);
    expect((await loadUser(t.withUser, id))?.roles.sort()).toEqual(["pemroses", "perujuk"]);
  });

  it("BBC cannot deactivate themselves or change their own position", async () => {
    const self = { userId: U.bbc, name: "BBC", positionCode: "BBC", employmentStatus: "ORGANIK", active: true };
    expect(await updateUser(deps, U.bbc, { ...self, active: false })).toMatchObject({ ok: false, status: 409 });
    expect(await updateUser(deps, U.bbc, { ...self, positionCode: "OB" })).toMatchObject({ ok: false, status: 409 });
  });

  it("non-bbc cannot edit users (403)", async () => {
    const res = await updateUser(deps, U.bm, {
      userId: U.security1,
      name: "X",
      positionCode: "BM",
      employmentStatus: "ORGANIK",
      active: true,
    });
    expect(res).toMatchObject({ ok: false, status: 403 });
    expect((await t.owner.query(`select position_code from users where id = $1`, [U.security1])).rows[0]).toEqual({
      position_code: "SECURITY",
    });
  });

  it("BBC resets a password: the old one stops working, sessions end, the new one works", async () => {
    const created = await createUser(deps, U.bbc, newUser("r"));
    if (!created.ok) throw new Error(created.message);
    const id = created.data.userId;
    expect((await signIn("ob-r@branchx.test", PASSWORD)).status).toBe(200);

    expect((await resetPassword(deps, U.bbc, { userId: id, password: "password-lain-456" })).ok).toBe(true);
    expect((await signIn("ob-r@branchx.test", PASSWORD)).status).toBe(401);
    expect((await signIn("ob-r@branchx.test", "password-lain-456")).status).toBe(200);
    const { rows } = await t.owner.query(`select count(*)::int as n from auth_sessions where user_id = $1`, [id]);
    expect(rows[0].n).toBe(1); // only the login after the reset
    expect(await audit("user.password_reset", id)).toHaveLength(1);
  });

  it("non-bbc cannot reset passwords (403)", async () => {
    expect(await resetPassword(deps, U.bm, { userId: U.security1, password: "password-lain-456" })).toMatchObject({
      ok: false,
      status: 403,
    });
  });

  it("listUsers returns data for bbc only", async () => {
    const list = await listUsers(t.withUser, U.bbc);
    expect(list?.users.some((u) => u.id === U.security1)).toBe(true);
    expect(list?.positions.find((p) => p.code === "BFTM")?.roles.sort()).toEqual(["pemroses", "perujuk", "verifikator"]);
    expect(await listUsers(t.withUser, U.bm)).toBeNull();
  });
});

describe("products", () => {
  it("BBC adds a product with a starting reward rule from the config defaults", async () => {
    const res = await createProduct(deps, U.bbc, { name: "Produk Uji", category: "Dana", retentionMonths: "6" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const { rows } = await t.owner.query(
      `select type, value::float as value, referrer_share::float as rs, processor_share::float as ps,
              to_char(effective_from, 'YYYY-MM-DD') as eff, created_by
         from reward_rules where product_id = $1`,
      [res.data.productId],
    );
    expect(rows).toEqual([{ type: "POIN", value: 10, rs: 50, ps: 50, eff: "2026-12-07", created_by: U.bbc }]);
    expect(await audit("product.create", res.data.productId)).toHaveLength(1);
  });

  it("rejects a duplicate product name with 409", async () => {
    expect(await createProduct(deps, U.bbc, { name: "Tabungan", category: "Dana", retentionMonths: 3 })).toMatchObject({
      ok: false,
      status: 409,
      message: "Nama produk sudah dipakai",
    });
  });

  it("BBC edits and deactivates a product, with an audit row", async () => {
    const res = await updateProduct(deps, U.bbc, {
      productId: PRODUCT_ID,
      name: "Tabungan",
      category: "Dana",
      retentionMonths: 4,
      active: false,
    });
    expect(res.ok).toBe(true);
    expect(await audit("product.update", PRODUCT_ID)).toEqual([
      { user_id: U.bbc, details: { retentionMonths: { from: 3, to: 4 }, active: { from: true, to: false } } },
    ]);
    await updateProduct(deps, U.bbc, { productId: PRODUCT_ID, name: "Tabungan", category: "Dana", retentionMonths: 3, active: true });
  });

  it.each([["branch_manager", U.bm], ["pemroses", U.csr1]])("%s cannot add or edit products (403)", async (_r, actor) => {
    expect(await createProduct(deps, actor, { name: `P ${actor}`, category: "Dana", retentionMonths: 3 })).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(
      await updateProduct(deps, actor, { productId: PRODUCT_ID, name: "X", category: "Dana", retentionMonths: 3, active: true }),
    ).toMatchObject({ ok: false, status: 403 });
    expect(await listProducts(t.withUser, actor)).toBeNull();
  });
});

describe("configuration", () => {
  it("BBC changes the SLA; the value is stored as JSON and audited", async () => {
    const res = await updateConfig(deps, U.bbc, { key: "verification_sla_business_days", value: "4" });
    expect(res.ok).toBe(true);
    const { rows } = await t.owner.query(`select value from app_config where key = 'verification_sla_business_days'`);
    expect(rows[0].value).toBe(4);
    expect(await audit("config.update", "verification_sla_business_days")).toEqual([
      { user_id: U.bbc, details: { from: 3, to: 4 } },
    ]);
  });

  it("changing one default share updates the other", async () => {
    expect((await updateConfig(deps, U.bbc, { key: "default_referrer_share", value: 60 })).ok).toBe(true);
    const { rows } = await t.owner.query(
      `select key, value from app_config where key in ('default_referrer_share','default_processor_share') order by key`,
    );
    expect(rows).toEqual([
      { key: "default_processor_share", value: 40 },
      { key: "default_referrer_share", value: 60 },
    ]);
  });

  it("rejects unknown keys and out-of-range values", async () => {
    expect(await updateConfig(deps, U.bbc, { key: "secret", value: 1 })).toMatchObject({ ok: false, status: 400 });
    expect(await updateConfig(deps, U.bbc, { key: "upload_max_files_per_referral", value: 10 })).toMatchObject({
      ok: false,
      status: 400,
    });
  });

  it("non-bbc cannot change configuration (403) or read the admin view", async () => {
    expect(await updateConfig(deps, U.bm, { key: "verification_sla_business_days", value: 9 })).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(await getConfig(t.withUser, U.bm)).toBeNull();
    const cfg = await getConfig(t.withUser, U.bbc);
    expect(cfg?.routing).toContainEqual({ processorPosition: "CSR", verifierPosition: "Branch Operation Supervisor" });
    expect(cfg?.fallbacks.map((f) => f.position)).toEqual(["Branch Manager", "Branch Operation Supervisor", "BFTM"]);
  });
});

describe("audit log", () => {
  it.each([["bbc", U.bbc], ["branch_manager", U.bm]])("%s sees the audit log", async (_r, actor) => {
    const page = await listAuditLogs(t.withUser, actor, {});
    expect(page?.rows.length).toBeGreaterThan(0);
    expect(page?.actions).toContain("user.create");
  });

  it.each([
    ["pemroses", U.csr1],
    ["verifikator", U.bos],
    ["perujuk", U.security1],
  ])("%s cannot see the audit log", async (_r, actor) => {
    expect(await listAuditLogs(t.withUser, actor, {})).toBeNull();
  });

  it("filters by user, action and Jakarta date", async () => {
    const byAction = await listAuditLogs(t.withUser, U.bm, { action: "config.update" });
    expect(byAction!.rows.every((r) => r.action === "config.update")).toBe(true);
    expect(byAction!.rows.length).toBeGreaterThan(0);

    const byUser = await listAuditLogs(t.withUser, U.bm, { userId: U.csr1 });
    expect(byUser!.rows.map((r) => r.action)).toEqual(["referral.create"]);
    expect(byUser!.rows[0]!.userName).toBe("CSR 1");

    // 23:30 Jakarta on 9 Dec is 16:30 UTC: belongs to 9 Dec, not 10 Dec.
    await t.owner.query(
      `insert into audit_logs (user_id, action, entity, created_at) values ($1, 'uji.tanggal', 'x', '2027-01-09T16:30:00Z')`,
      [U.bbc],
    );
    const day = (d: string) => listAuditLogs(t.withUser, U.bbc, { action: "uji.tanggal", from: d, to: d });
    expect((await day("2027-01-09"))!.rows).toHaveLength(1);
    expect((await day("2027-01-10"))!.rows).toHaveLength(0);
  });

  it("pages through older entries, AUDIT_LIMIT at a time", async () => {
    await t.owner.query(
      `insert into audit_logs (user_id, action, entity, created_at)
       select $1, 'uji.halaman', 'x', '2027-02-01T00:00:00Z'::timestamptz + make_interval(secs => g)
       from generate_series(1, $2) g`,
      [U.bbc, AUDIT_LIMIT + 1],
    );
    const p1 = await listAuditLogs(t.withUser, U.bbc, { action: "uji.halaman" });
    const p2 = await listAuditLogs(t.withUser, U.bbc, { action: "uji.halaman", page: "2" });
    expect(p1!.rows).toHaveLength(AUDIT_LIMIT);
    expect(p1!.truncated).toBe(true);
    expect(p2!.rows).toHaveLength(1);
    expect(p2!.truncated).toBe(false);
    // Newest first: page 2 holds the oldest entry, which page 1 does not repeat.
    expect(p1!.rows.map((r) => r.id)).not.toContain(p2!.rows[0]!.id);
    expect(p2!.rows[0]!.createdAt.getTime()).toBeLessThan(p1!.rows.at(-1)!.createdAt.getTime());
  });

  it("ignores malformed filters instead of failing", async () => {
    const page = await listAuditLogs(t.withUser, U.bbc, { from: "kemarin", userId: "" });
    expect(page?.rows.length).toBeGreaterThan(0);
  });

  it("audit logs stay insert-only for the app role, even for bbc", async () => {
    expect(await pgErrorOf(t.withUser(U.bbc, (tx) => tx.execute(`delete from audit_logs`)))).toMatch(/permission denied/);
    expect(await pgErrorOf(t.withUser(U.bbc, (tx) => tx.execute(`update audit_logs set action = 'x'`)))).toMatch(
      /permission denied/,
    );
  });
});
