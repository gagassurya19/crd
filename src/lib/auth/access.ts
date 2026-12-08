/**
 * Route access rules and navigation, from the "Daftar layar" table in
 * docs/TECH_SPEC.md. Pure functions: the single source of truth for both
 * page guards (403) and which menu items are shown.
 */

export const APP_ROLES = ["perujuk", "pemroses", "verifikator", "branch_manager", "bbc"] as const;
export type AppRole = (typeof APP_ROLES)[number];

/** Most specific prefix first. Routes not listed are open to every logged-in user. */
const ROUTE_RULES: ReadonlyArray<{ prefix: string; roles: readonly AppRole[] }> = [
  { prefix: "/admin/audit", roles: ["bbc", "branch_manager"] },
  { prefix: "/admin", roles: ["bbc"] },
  { prefix: "/verifikasi", roles: ["verifikator", "branch_manager"] },
  { prefix: "/dashboard", roles: ["branch_manager"] },
  { prefix: "/sengketa", roles: ["branch_manager"] },
  { prefix: "/reward/rekap", roles: ["branch_manager", "bbc"] },
  { prefix: "/klaim", roles: ["branch_manager"] },
  { prefix: "/ekspor", roles: ["branch_manager", "bbc"] },
];

function matches(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function requiredRoles(pathname: string): readonly AppRole[] | null {
  return ROUTE_RULES.find((r) => matches(pathname, r.prefix))?.roles ?? null;
}

export function canAccess(pathname: string, roles: readonly AppRole[]): boolean {
  const required = requiredRoles(pathname);
  return required === null || required.some((r) => roles.includes(r));
}

export interface NavItem {
  href: string;
  label: string;
}

/** Phase 1 screens. Labels are UI text (Bahasa Indonesia). */
const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Beranda" },
  { href: "/referral", label: "Referral saya" },
  { href: "/referral/baru", label: "Catat lead" },
  { href: "/reward", label: "Reward saya" },
  { href: "/verifikasi", label: "Antrean verifikasi" },
  { href: "/dashboard", label: "Dashboard cabang" },
  { href: "/reward/rekap", label: "Papan peringkat" },
  { href: "/ekspor", label: "Ekspor referral" },
  { href: "/sengketa", label: "Sengketa" },
  { href: "/admin/user", label: "Personel" },
  { href: "/admin/produk", label: "Produk" },
  { href: "/admin/konfigurasi", label: "Konfigurasi" },
  { href: "/admin/audit", label: "Audit log" },
];

export function visibleNav(roles: readonly AppRole[]): NavItem[] {
  return NAV_ITEMS.filter((item) => canAccess(item.href, roles));
}

export function isAppRole(value: string): value is AppRole {
  return (APP_ROLES as readonly string[]).includes(value);
}
