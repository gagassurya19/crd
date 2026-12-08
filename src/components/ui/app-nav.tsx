"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BarChart3,
  ClipboardCheck,
  FileDown,
  FilePlus2,
  Gift,
  House,
  ListChecks,
  Menu,
  Package,
  Scale,
  ScrollText,
  Settings,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { NavItem } from "@/lib/auth/access";
import { Dialog } from "@/components/ui/dialog";

const ICON: Record<string, LucideIcon> = {
  "/": House,
  "/referral": ListChecks,
  "/referral/baru": FilePlus2,
  "/reward": Gift,
  "/verifikasi": ClipboardCheck,
  "/dashboard": BarChart3,
  "/reward/rekap": Trophy,
  "/ekspor": FileDown,
  "/sengketa": Scale,
  "/admin/user": Users,
  "/admin/produk": Package,
  "/admin/konfigurasi": Settings,
  "/admin/audit": ScrollText,
};

/** Daily work vs. branch oversight/admin. Grouping is presentation only; access.ts decides visibility. */
const WORK = new Set(["/", "/referral", "/referral/baru", "/reward", "/verifikasi"]);

/** The most specific nav href that contains the current path (so /referral/baru does not light up /referral). */
function activeHref(pathname: string, items: readonly NavItem[]): string | null {
  let best: string | null = null;
  for (const { href } of items) {
    const hit = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
    if (hit && (best === null || href.length > best.length)) best = href;
  }
  return best;
}

function Icon({ href, className }: { href: string; className: string }) {
  const C = ICON[href] ?? ListChecks;
  return <C aria-hidden="true" className={className} />;
}

/** Pending work per menu href (e.g. verification queue). Missing or 0 = no badge. */
export type NavBadges = Readonly<Record<string, number>>;

const BADGE_LABEL: Record<string, string> = {
  "/verifikasi": "menunggu verifikasi",
  "/referral": "perlu tindakan",
  "/sengketa": "sengketa terbuka",
};

function Badge({ href, count, tone }: { href: string; count: number; tone: "dark" | "light" }) {
  if (count <= 0) return null;
  return (
    <span
      className={`ml-auto inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] leading-5 font-semibold tabular-nums ${
        tone === "dark" ? "bg-gold-500 text-brand-950" : "bg-danger-700 text-white"
      }`}
    >
      {count > 99 ? "99+" : count}
      <span className="sr-only"> {BADGE_LABEL[href] ?? "baru"}</span>
    </span>
  );
}

export function SidebarNav({ items, badges = {} }: { items: readonly NavItem[]; badges?: NavBadges }) {
  const active = activeHref(usePathname(), items);
  const groups = [
    { title: "Kerja", items: items.filter((i) => WORK.has(i.href)) },
    { title: "Cabang", items: items.filter((i) => !WORK.has(i.href)) },
  ].filter((g) => g.items.length > 0);

  return (
    <nav aria-label="Menu utama" className="space-y-6">
      {groups.map((g) => (
        <div key={g.title}>
          <p className="px-3 text-[11px] font-semibold tracking-wider text-brand-100/70 uppercase">{g.title}</p>
          <ul className="mt-2 space-y-0.5">
            {g.items.map((item) => {
              const isActive = item.href === active;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`relative flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500 ${
                      isActive
                        ? "bg-brand-800 font-medium text-white before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-gold-500"
                        : "text-brand-100 hover:bg-brand-800/60 hover:text-white"
                    }`}
                  >
                    <Icon href={item.href} className="size-4 shrink-0" />
                    {item.label}
                    <Badge href={item.href} count={badges[item.href] ?? 0} tone="dark" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

const MOBILE_PRIMARY = ["/", "/referral", "/referral/baru", "/reward"];

/** Bottom bar: four fixed destinations + "Lainnya" sheet for the rest. No sideways scrolling. */
export function MobileNav({ items, badges = {} }: { items: readonly NavItem[]; badges?: NavBadges }) {
  const active = activeHref(usePathname(), items);
  const [open, setOpen] = useState(false);
  const fixed = items.filter((i) => MOBILE_PRIMARY.includes(i.href));
  const others = items.filter((i) => !MOBILE_PRIMARY.includes(i.href));
  // A single extra item gets its own tab (still max 5): no "Lainnya" sheet with one entry.
  const primary = others.length === 1 ? [...fixed, ...others] : fixed;
  const rest = others.length === 1 ? [] : others;
  const restActive = rest.some((i) => i.href === active);
  const restPending = rest.reduce((n, i) => n + (badges[i.href] ?? 0), 0);

  const tab = (isActive: boolean) =>
    `flex flex-1 flex-col items-center gap-0.5 px-1 pt-2 pb-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-700 ${
      isActive ? "text-brand-800" : "text-muted hover:text-brand-800"
    }`;

  return (
    <>
      <nav
        aria-label="Menu bawah"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {primary.map((item) => {
          const isActive = item.href === active;
          return (
            <Link key={item.href} href={item.href} aria-current={isActive ? "page" : undefined} className={tab(isActive)}>
              <span
                className={`relative flex h-7 w-12 items-center justify-center rounded-full ${isActive ? "bg-brand-50" : ""}`}
              >
                <Icon href={item.href} className="size-5" />
                {(badges[item.href] ?? 0) > 0 && (
                  <span className="absolute -top-1 right-0.5">
                    <Badge href={item.href} count={badges[item.href] ?? 0} tone="light" />
                  </span>
                )}
              </span>
              <span className="text-center leading-tight">{item.label}</span>
            </Link>
          );
        })}
        {rest.length > 0 && (
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => setOpen(true)}
            className={tab(restActive)}
          >
            <span
              className={`relative flex h-7 w-12 items-center justify-center rounded-full ${restActive ? "bg-brand-50" : ""}`}
            >
              <Menu aria-hidden="true" className="size-5" />
              {restPending > 0 && (
                <span aria-hidden="true" className="absolute top-0.5 right-2.5 size-2 rounded-full bg-danger-700" />
              )}
            </span>
            <span>
              Lainnya
              {restPending > 0 && <span className="sr-only"> ({restPending} perlu tindakan)</span>}
            </span>
          </button>
        )}
      </nav>

      <Dialog open={open} onClose={() => setOpen(false)} title="Menu lainnya" side="bottom">
        <ul className="-mx-3 space-y-0.5">
          {rest.map((item) => {
            const isActive = item.href === active;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className={`flex items-center gap-3 rounded-md px-3 py-3 text-sm ${
                    isActive ? "bg-brand-50 font-medium text-brand-800" : "text-ink hover:bg-canvas"
                  }`}
                >
                  <Icon href={item.href} className="size-5 text-brand-700" />
                  {item.label}
                  <Badge href={item.href} count={badges[item.href] ?? 0} tone="light" />
                </Link>
              </li>
            );
          })}
        </ul>
      </Dialog>
    </>
  );
}
