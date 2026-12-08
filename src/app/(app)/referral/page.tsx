import Link from "next/link";
import { withUser } from "@/db/client";
import { REFERRAL_STATUSES, type DisputeStatus } from "@/domain/referral";
import { requireUser } from "@/lib/auth/session";
import {
  listFilterSchema,
  listMyDisputes,
  listMyReferralsPage,
  listProducts,
  type ListTab,
} from "@/server/referrals/queries";
import { StatusBadge } from "@/components/referral/status-badge";
import { STATUS_LABEL } from "@/components/referral/status";
import { formatDate, formatDateTime } from "@/components/referral/format";
import { inputClass, primaryButton, secondaryButton } from "@/components/referral/ui";
import { ChevronRight, FilePlus2, ListChecks, Search } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterForm } from "@/components/ui/filter-form";
import { ActiveFilters, Pager } from "@/components/ui/list-controls";

const TABS: Array<{ id: ListTab; label: string }> = [
  { id: "perujuk", label: "Sebagai perujuk" },
  { id: "pemroses", label: "Sebagai pemroses" },
];

const DISPUTE_BADGE: Record<DisputeStatus, { label: string; cls: string }> = {
  TERBUKA: { label: "Menunggu keputusan", cls: "bg-warning-50 text-warning-700 ring-gold-100" },
  TETAP_PERUJUK_PERTAMA: { label: "Tetap ke perujuk pertama", cls: "bg-neutral-100 text-neutral-700 ring-neutral-300" },
  DIPINDAH_KE_PENGAJU: { label: "Dipindah ke Anda", cls: "bg-success-50 text-success-700 ring-emerald-200" },
};

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function ReferralListPage({ searchParams }: PageProps<"/referral">) {
  const user = await requireUser();
  const sp = await searchParams;
  const filter = listFilterSchema.parse({
    tab: first(sp.tab),
    status: first(sp.status) || undefined,
    productId: first(sp.productId) || undefined,
    q: first(sp.q),
    page: first(sp.page),
  });
  const canProcess = user.roles.includes("pemroses") || filter.tab === "pemroses";
  const visibleTabs = canProcess ? TABS : TABS.filter((t) => t.id === "perujuk");

  const [{ items, page, hasMore }, products, myDisputes] = await Promise.all([
    listMyReferralsPage(withUser, user.id, filter),
    listProducts(withUser, user.id),
    listMyDisputes(withUser, user.id),
  ]);

  const params = { tab: filter.tab, status: filter.status, productId: filter.productId, q: filter.q };
  const chips = [
    filter.q ? { key: "q", label: `Cari: “${filter.q}”` } : null,
    filter.status ? { key: "status", label: `Status: ${STATUS_LABEL[filter.status]}` } : null,
    filter.productId
      ? { key: "productId", label: `Produk: ${products.find((p) => p.id === filter.productId)?.name ?? "—"}` }
      : null,
  ].filter((c) => c !== null);

  return (
    <section>
      <PageHeader
        title="Referral saya"
        description="Status setiap nasabah yang Anda rujuk atau proses."
        actions={
          // Desktop already has "Catat lead" in the top bar.
          <Link href="/referral/baru" className={`${primaryButton} text-sm md:hidden`}>
            <FilePlus2 aria-hidden="true" className="size-4" />
            Catat lead
          </Link>
        }
      />

      {visibleTabs.length > 1 && (
        <nav aria-label="Tab referral" className="flex border-b border-line">
          {visibleTabs.map((tab) => (
            <Link
              key={tab.id}
              href={`/referral?tab=${tab.id}`}
              aria-current={filter.tab === tab.id ? "page" : undefined}
              className={`-mb-px flex-1 border-b-2 px-2 py-2.5 text-center text-sm transition-colors sm:flex-none sm:px-4 ${
                filter.tab === tab.id
                  ? "border-brand-800 font-semibold text-brand-800"
                  : "border-transparent text-muted hover:text-brand-800"
              }`}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
      )}

      <FilterForm
        key={`${filter.tab}|${filter.status ?? ""}|${filter.productId ?? ""}|${filter.q ?? ""}`}
        className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-line bg-white p-3 shadow-card sm:flex sm:items-end"
      >
        <input type="hidden" name="tab" value={filter.tab} />
        <div className="col-span-2 min-w-0 sm:flex-1">
          <label htmlFor="cari" className="text-xs font-medium text-muted">
            Cari nasabah
          </label>
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 mt-0.5 size-4 -translate-y-1/2 text-subtle" />
            <input
              id="cari"
              name="q"
              type="search"
              defaultValue={filter.q ?? ""}
              maxLength={50}
              placeholder="Nama panggilan atau 4 digit akhir HP/CIF/rek."
              enterKeyHint="search"
              className={`${inputClass} pl-9`}
            />
          </div>
        </div>
        <label className="min-w-0 text-xs font-medium text-muted sm:w-44">
          Status
          <select name="status" defaultValue={filter.status ?? ""} className={inputClass}>
            <option value="">Semua</option>
            {REFERRAL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 text-xs font-medium text-muted sm:w-48">
          Produk
          <select name="productId" defaultValue={filter.productId ?? ""} className={inputClass}>
            <option value="">Semua</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={`${secondaryButton} col-span-2 text-sm`}>
          <Search aria-hidden="true" className="size-4" />
          Cari
        </button>
      </FilterForm>
      <ActiveFilters path="/referral" params={params} chips={chips} keep={{ tab: filter.tab }} />

      {items.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon={<ListChecks aria-hidden="true" className="size-5" />}
            title="Belum ada referral"
            description={
              filter.status || filter.productId || filter.q
                ? "Tidak ada referral yang cocok dengan pencarian atau filter ini."
                : "Referral yang Anda catat atau proses akan muncul di sini."
            }
            action={
              <Link href="/referral/baru" className={`${primaryButton} text-sm`}>
                <FilePlus2 aria-hidden="true" className="size-4" />
                Catat lead
              </Link>
            }
          />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-line overflow-hidden rounded-lg border border-line bg-white shadow-card">
          {items.map((r) => (
            <li key={r.id}>
              <Link
                href={`/referral/${r.id}`}
                className="group block px-4 py-3 transition-colors hover:bg-brand-50/50 focus-visible:bg-brand-50 focus-visible:outline-none"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">
                      {r.productName}
                      {r.customerNickname ? ` · ${r.customerNickname}` : ""}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-muted">
                      {[r.phoneMasked && `HP ${r.phoneMasked}`, r.cifMasked && `CIF ${r.cifMasked}`, r.accountMasked && `Rek ${r.accountMasked}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {filter.tab === "perujuk" ? `Pemroses: ${r.processorName}` : `Perujuk: ${r.referrerName}`} ·{" "}
                      {formatDate(r.leadDate)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <StatusBadge status={r.status} />
                    <ChevronRight
                      aria-hidden="true"
                      className="size-4 text-subtle transition-transform group-hover:translate-x-0.5"
                    />
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager path="/referral" params={params} page={page} hasMore={hasMore} />

      {myDisputes.length > 0 && (
        <section className="mt-8">
          <h2 className="text-sm font-semibold text-ink">Sengketa yang saya ajukan</h2>
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-white text-sm shadow-card">
            {myDisputes.map((d) => {
              const badge = DISPUTE_BADGE[d.status];
              return (
                <li key={d.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium">{d.productName ?? "Referral duplikat"}</p>
                      <p className="mt-0.5 text-xs text-muted">Diajukan {formatDateTime(d.createdAt)}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink">Alasan: {d.reason}</p>
                  {d.decisionNote && <p className="mt-1 text-xs text-muted">Catatan BM: {d.decisionNote}</p>}
                  {d.referralId && (
                    <Link href={`/referral/${d.referralId}`} className="mt-1 inline-flex items-center gap-0.5 text-xs font-medium text-brand-700 hover:underline">
                      Lihat referral
                      <ChevronRight aria-hidden="true" className="size-3.5" />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </section>
  );
}
