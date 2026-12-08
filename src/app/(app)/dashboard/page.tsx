import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ChevronRight, CircleCheck, Scale } from "lucide-react";
import { withUser } from "@/db/client";
import { REFERRAL_STATUSES } from "@/domain/referral";
import { requireAccess } from "@/lib/auth/session";
import { getBranchDashboard, type CountRow, type StatusCounts } from "@/server/referrals/dashboard";
import { STATUS_DOT, STATUS_LABEL } from "@/components/referral/status";
import { formatDateTime } from "@/components/referral/format";
import { PageHeader } from "@/components/ui/page-header";
import { DataTable, Td, Th, trClass } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { StatTile } from "@/components/ui/stat-tile";
import { Alert } from "@/components/ui/alert";

function CountTable({ title, firstColumn, rows }: { title: string; firstColumn: string; rows: CountRow[] }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-sm font-semibold text-ink">{title}</h2>
      <DataTable caption={title} minWidth="min-w-[40rem]">
        <thead>
          <tr>
            <Th>{firstColumn}</Th>
            {REFERRAL_STATUSES.map((s) => (
              <Th key={s} align="right">
                {STATUS_LABEL[s]}
              </Th>
            ))}
            <Th align="right">Total</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={`${trClass} ${r.counts.total === 0 ? "[&>td]:text-subtle" : ""}`}>
              <Td>
                <span className="font-medium">{r.label}</span>
                {r.sublabel && <span className="block text-xs text-muted">{r.sublabel}</span>}
              </Td>
              {REFERRAL_STATUSES.map((s) => (
                <Td key={s} align="right">
                  {r.counts[s]}
                </Td>
              ))}
              <Td align="right" className="font-semibold">
                {r.counts.total}
              </Td>
            </tr>
          ))}
        </tbody>
      </DataTable>
    </section>
  );
}

function StatusTiles({ totals }: { totals: StatusCounts }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
      <StatTile label="Total referral" value={totals.total} accent="brand" />
      {REFERRAL_STATUSES.map((s) => (
        <StatTile
          key={s}
          label={
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={`size-1.5 rounded-full ${STATUS_DOT[s]}`} />
              {STATUS_LABEL[s]}
            </span>
          }
          value={totals[s]}
        />
      ))}
    </div>
  );
}

export default async function DashboardPage() {
  const user = await requireAccess("/dashboard");
  const d = await getBranchDashboard(withUser, user.id);
  if (!d) notFound();

  return (
    <section>
      <PageHeader title="Dashboard cabang" description="Semua referral cabang, dihitung per perujuk." />

      {d.openDisputes > 0 && (
        <div className="mb-6">
          <Alert
            tone="warning"
            title={`${d.openDisputes} sengketa terbuka`}
            action={
              <Link
                href="/sengketa"
                className="inline-flex items-center gap-1 text-sm font-medium text-warning-800 underline-offset-4 hover:underline"
              >
                <Scale aria-hidden="true" className="size-4" />
                Buka sengketa
              </Link>
            }
          >
            Menunggu keputusan Branch Manager.
          </Alert>
        </div>
      )}

      <StatusTiles totals={d.totals} />

      <section className="mt-8">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">Antrean lewat SLA</h2>
          <span className="text-xs text-muted">SLA {d.slaDays} hari kerja</span>
        </div>
        {d.overdue.length === 0 ? (
          <EmptyState
            compact
            icon={<CircleCheck aria-hidden="true" className="size-5" />}
            title="Semua antrean dalam SLA"
            description="Tidak ada antrean verifikasi yang lewat SLA."
          />
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white shadow-card">
            {d.overdue.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/referral/${r.id}?from=dashboard`}
                  className="group block border-l-4 border-l-danger-700 px-4 py-3 transition-colors hover:bg-brand-50/50 focus-visible:bg-brand-50 focus-visible:outline-none"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">
                        {r.productName}
                        {r.customerNickname ? ` · ${r.customerNickname}` : ""}
                        {r.phoneMasked ? <span className="font-mono text-sm text-muted"> · HP {r.phoneMasked}</span> : ""}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        Perujuk: {r.referrerName} · Pemroses: {r.processorName}
                      </p>
                      <p className="mt-0.5 text-xs text-subtle">
                        Verifikator: {r.verifierName ?? "—"} · Masuk antrean {formatDateTime(r.enteredQueueAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-danger-50 px-2 py-0.5 text-xs font-medium text-danger-700 ring-1 ring-red-200 ring-inset">
                        <AlertTriangle aria-hidden="true" className="size-3" />
                        {r.businessDaysWaiting} hari kerja
                      </span>
                      <ChevronRight aria-hidden="true" className="hidden size-4 text-subtle sm:block" />
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <CountTable title="Per personel" firstColumn="Personel" rows={d.byPerson} />
      <CountTable title="Per jabatan" firstColumn="Jabatan" rows={d.byPosition} />
      <CountTable title="Per produk" firstColumn="Produk" rows={d.byProduct} />
    </section>
  );
}
