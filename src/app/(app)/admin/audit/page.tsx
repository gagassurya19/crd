import Link from "next/link";
import { notFound } from "next/navigation";
import { withUser } from "@/db/client";
import { requireAccess } from "@/lib/auth/session";
import { AUDIT_LIMIT, listAuditLogs } from "@/server/admin/service";
import { formatDateTime } from "@/components/referral/format";
import { inputClass, labelClass } from "@/components/referral/ui";
import { ArrowRight, ScrollText } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterForm } from "@/components/ui/filter-form";
import { ActiveFilters, Pager } from "@/components/ui/list-controls";
import {
  actionCategory,
  actionLabel,
  describeDetails,
  entityHref,
  entityLabel,
  shortId,
} from "@/components/audit/format";

const CATEGORY_CLASS: Record<string, string> = {
  Referral: "bg-brand-50 text-brand-800 ring-brand-100",
  Sengketa: "bg-warning-50 text-warning-800 ring-gold-100",
  Lampiran: "bg-canvas text-muted ring-line-strong",
  Personel: "bg-bronze-50 text-bronze-800 ring-bronze-200",
  Produk: "bg-success-50 text-success-700 ring-emerald-200",
  Konfigurasi: "bg-danger-50 text-danger-800 ring-red-200",
  Lainnya: "bg-canvas text-muted ring-line-strong",
};

function first(v: string | string[] | undefined): string | undefined {
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.trim() !== "" ? s : undefined;
}

/** Audit log for bbc and branch_manager. Filters travel as query params (GET form). */
export default async function Page({ searchParams }: PageProps<"/admin/audit">) {
  const user = await requireAccess("/admin/audit");
  const sp = await searchParams;
  const filter = {
    userId: first(sp.user),
    action: first(sp.aksi),
    from: first(sp.dari),
    to: first(sp.sampai),
    page: first(sp.page),
  };
  const page = await listAuditLogs(withUser, user.id, filter);
  if (!page) notFound();
  const pageNo = Math.max(1, Number(filter.page) || 1);
  const names = new Map(page.users.map((u) => [u.id, u.name]));
  const params = { user: filter.userId, aksi: filter.action, dari: filter.from, sampai: filter.to };
  const chips = [
    filter.userId ? { key: "user", label: `User: ${names.get(filter.userId) ?? "—"}` } : null,
    filter.action ? { key: "aksi", label: `Aksi: ${actionLabel(filter.action)}` } : null,
    filter.from ? { key: "dari", label: `Dari ${filter.from}` } : null,
    filter.to ? { key: "sampai", label: `Sampai ${filter.to}` } : null,
  ].filter((c) => c !== null);

  return (
    <section className="max-w-5xl">
      <PageHeader title="Audit log" description="Jejak setiap perubahan data dan status, hanya bisa ditambah." />

      <FilterForm
        key={JSON.stringify(params)}
        className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-white p-4 shadow-card sm:grid-cols-4"
      >
        <label className="block">
          <span className={labelClass}>User</span>
          <select name="user" defaultValue={filter.userId ?? ""} className={inputClass}>
            <option value="">Semua</option>
            {page.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelClass}>Aksi</span>
          <select name="aksi" defaultValue={filter.action ?? ""} className={inputClass}>
            <option value="">Semua</option>
            {page.actions.map((a) => (
              <option key={a} value={a}>
                {actionLabel(a)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelClass}>Dari tanggal</span>
          <input type="date" name="dari" defaultValue={filter.from} className={inputClass} />
        </label>
        <label className="block">
          <span className={labelClass}>Sampai tanggal</span>
          <input type="date" name="sampai" defaultValue={filter.to} className={inputClass} />
        </label>
      </FilterForm>
      <ActiveFilters path="/admin/audit" params={params} chips={chips} />

      {page.rows.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={<ScrollText aria-hidden="true" className="size-5" />}
            title="Tidak ada aksi yang cocok"
            description="Ubah filter user, aksi, atau rentang tanggal."
          />
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-white shadow-card">
          {page.rows.map((r) => {
            const href = entityHref(r.entity, r.entityId);
            const category = actionCategory(r.action);
            const lines = describeDetails(r.action, r.details, names);
            return (
              <li key={r.id} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${CATEGORY_CLASS[category]}`}
                    >
                      {category}
                    </span>
                    <span className="font-medium text-ink">{actionLabel(r.action)}</span>
                  </div>
                  <span className="text-xs text-muted tabular-nums">{formatDateTime(r.createdAt)}</span>
                </div>
                <p className="mt-1 text-muted">
                  oleh <span className="text-ink">{r.userName ?? "Sistem"}</span>
                  {r.entityId && (
                    <>
                      {" · "}
                      {entityLabel(r.entity)}{" "}
                      {href ? (
                        <Link
                          href={href}
                          title={r.entityId}
                          className="font-mono text-xs font-medium text-brand-700 hover:underline"
                        >
                          {shortId(r.entityId)}
                        </Link>
                      ) : (
                        <span title={r.entityId} className="font-mono text-xs">
                          {shortId(r.entityId)}
                        </span>
                      )}
                    </>
                  )}
                </p>
                {lines.length > 0 && (
                  <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-md bg-canvas px-3 py-2 text-xs">
                    {lines.map((l, i) => (
                      <div key={i} className="contents">
                        <dt className="text-muted">{l.label}</dt>
                        <dd className="min-w-0 break-words text-ink">
                          {l.value ?? (
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              <span className="text-muted line-through decoration-subtle/60">{l.from}</span>
                              <ArrowRight aria-label="menjadi" className="size-3 shrink-0 text-subtle" />
                              <span className="font-medium">{l.to}</span>
                            </span>
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                {r.details != null && (
                  <details className="group mt-1.5">
                    <summary className="cursor-pointer text-xs font-medium text-brand-700 select-none hover:text-brand-900">
                      Data mentah
                    </summary>
                    <pre className="mt-1.5 overflow-x-auto rounded-md border border-line bg-canvas p-2 font-mono text-xs whitespace-pre-wrap break-all text-ink">
                      {JSON.stringify(r.details, null, 2)}
                    </pre>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Pager
        path="/admin/audit"
        params={params}
        page={pageNo}
        hasMore={page.truncated}
        prevLabel="Lebih baru"
        nextLabel="Lebih lama"
      />
      <p className="mt-2 text-xs text-subtle">{AUDIT_LIMIT} aksi per halaman, terbaru di atas.</p>
    </section>
  );
}
