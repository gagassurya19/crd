import { describe, expect, it } from "vitest";
import { canAccess, visibleNav, type AppRole } from "@/lib/auth/access";

const SECURITY: AppRole[] = ["perujuk"];
const TELLER: AppRole[] = ["perujuk", "pemroses"];
const BOS: AppRole[] = ["perujuk", "verifikator"];
const BM: AppRole[] = ["perujuk", "branch_manager"];
const BBC: AppRole[] = ["perujuk", "bbc"];

describe("route access", () => {
  it("AC-02: perujuk-only user (Security) cannot open /verifikasi or /admin/*", () => {
    expect(canAccess("/verifikasi", SECURITY)).toBe(false);
    for (const p of ["/admin/user", "/admin/produk", "/admin/konfigurasi", "/admin/audit", "/admin/aturan-reward"]) {
      expect(canAccess(p, SECURITY)).toBe(false);
    }
  });

  it("AC-02: Security's menu does not show /verifikasi or /admin/*", () => {
    const hrefs = visibleNav(SECURITY).map((i) => i.href);
    expect(hrefs).not.toContain("/verifikasi");
    expect(hrefs.some((h) => h.startsWith("/admin"))).toBe(false);
    expect(hrefs).toEqual(["/", "/referral", "/referral/baru", "/reward"]);
  });

  it("open screens are available to every logged-in user", () => {
    for (const p of ["/", "/referral", "/referral/baru", "/referral/abc", "/reward"]) {
      expect(canAccess(p, SECURITY)).toBe(true);
    }
  });

  it("/verifikasi: verifikator and branch_manager only", () => {
    expect(canAccess("/verifikasi", BOS)).toBe(true);
    expect(canAccess("/verifikasi", BM)).toBe(true);
    expect(canAccess("/verifikasi", TELLER)).toBe(false);
    expect(canAccess("/verifikasi", BBC)).toBe(false);
  });

  it("/admin: bbc only, except /admin/audit which branch_manager can also open", () => {
    expect(canAccess("/admin/user", BBC)).toBe(true);
    expect(canAccess("/admin/user", BM)).toBe(false);
    expect(canAccess("/admin/audit", BM)).toBe(true);
    expect(canAccess("/admin/audit", BBC)).toBe(true);
    expect(canAccess("/admin/audit", BOS)).toBe(false);
  });

  it("branch_manager-only screens", () => {
    for (const p of ["/dashboard", "/sengketa", "/klaim"]) {
      expect(canAccess(p, BM)).toBe(true);
      expect(canAccess(p, BBC)).toBe(false);
      expect(canAccess(p, BOS)).toBe(false);
    }
    expect(canAccess("/reward/rekap", BBC)).toBe(true);
    expect(canAccess("/reward/rekap", TELLER)).toBe(false);
  });

  it("/ekspor (referral export): branch_manager and bbc only", () => {
    expect(canAccess("/ekspor", BM)).toBe(true);
    expect(canAccess("/ekspor", BBC)).toBe(true);
    expect(canAccess("/ekspor", BOS)).toBe(false);
    expect(canAccess("/ekspor", TELLER)).toBe(false);
    expect(canAccess("/ekspor", SECURITY)).toBe(false);
  });

  it("prefix match does not leak to look-alike paths", () => {
    expect(canAccess("/administrasi", SECURITY)).toBe(true);
    expect(canAccess("/verifikasi-lain", SECURITY)).toBe(true);
  });
});
