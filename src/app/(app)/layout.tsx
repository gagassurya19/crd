import Link from "next/link";
import { FilePlus2, LogOut } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { visibleNav } from "@/lib/auth/access";
import { signOutAction } from "@/server/actions/auth";
import { BrandMark } from "@/components/ui/brand-mark";
import { MobileNav, SidebarNav } from "@/components/ui/app-nav";
import { ToastProvider } from "@/components/ui/toast";
import { withUser } from "@/db/client";
import { navCounts } from "@/server/referrals/queries";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

const today = () =>
  new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date());

/**
 * Shell for every logged-in screen. Sidebar on desktop, bottom nav on mobile.
 * The menu only lists screens the user's roles may open (AC-02).
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const nav = visibleNav(user.roles);
  const canRecord = nav.some((i) => i.href === "/referral/baru");
  const counts = await navCounts(withUser, user.id);
  // Only for menu entries the user can open; zero shows nothing.
  const badges: Record<string, number> = {
    "/verifikasi": counts.verifyQueue,
    "/referral": counts.processorTodo,
    "/sengketa": counts.openDisputes,
  };

  return (
    <ToastProvider>
    <div className="flex min-h-screen flex-1 flex-col md:flex-row">
      <a
        href="#konten"
        className="sr-only z-50 rounded-md bg-white px-3 py-2 text-sm font-medium text-brand-800 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Lompat ke konten
      </a>

      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-brand-900 md:flex">
        <div className="border-b border-white/10 px-5 py-5">
          <BrandMark tone="dark" />
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-5">
          <SidebarNav items={nav} badges={badges} />
        </div>
        <div className="border-t border-white/10 p-3">
          <div className="flex items-center gap-3 rounded-md px-2 py-2">
            <span
              aria-hidden="true"
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-700 text-sm font-semibold text-white"
            >
              {initials(user.name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white" title={user.name}>
                {user.name}
              </p>
              <p className="truncate text-xs text-brand-100">{user.positionName}</p>
            </div>
            <form action={signOutAction}>
              <button
                type="submit"
                aria-label="Keluar"
                title="Keluar"
                className="flex size-9 items-center justify-center rounded-md text-brand-100 transition-colors hover:bg-brand-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500"
              >
                <LogOut aria-hidden="true" className="size-4" />
              </button>
            </form>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between bg-brand-900 px-4 py-3 md:hidden">
        <BrandMark tone="dark" showBranch={false} compact />
        <div className="flex items-center gap-2">
          <span className="max-w-[9rem] truncate text-xs text-brand-100">{user.name}</span>
          <form action={signOutAction}>
            <button
              type="submit"
              aria-label="Keluar"
              className="flex size-11 items-center justify-center rounded-md text-brand-100 hover:bg-brand-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500"
            >
              <LogOut aria-hidden="true" className="size-5" />
            </button>
          </form>
        </div>
      </header>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="hidden h-14 items-center justify-between border-b border-line bg-white px-8 md:flex">
          <p className="text-sm text-muted">
            KCP Jakarta TIM · <span className="capitalize">{today()}</span>
          </p>
          {canRecord && (
            <Link
              href="/referral/baru"
              className="inline-flex items-center gap-2 rounded-md bg-brand-800 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
            >
              <FilePlus2 aria-hidden="true" className="size-4" />
              Catat lead
            </Link>
          )}
        </div>
        <main
          id="konten"
          className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-[calc(5rem+env(safe-area-inset-bottom))] md:px-8 md:py-8 md:pb-8"
        >
          {children}
        </main>
      </div>

      <MobileNav items={nav} badges={badges} />
    </div>
    </ToastProvider>
  );
}
