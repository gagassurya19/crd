import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, ShieldAlert } from "lucide-react";
import { withUser } from "@/db/client";
import {
  EXPORT_MAX_ROWS,
  exportFileName,
  exportRange,
  exportSearchParams,
  parseExportParams,
  shiftAnchor,
  type ExportBasis,
  type ExportParams,
  type ExportPeriod,
} from "@/domain/export";
import { REFERRAL_STATUSES } from "@/domain/referral";
import { requireAccess } from "@/lib/auth/session";
import { jakartaDate } from "@/lib/dates";
import { EXPORT_HEADER, EXPORT_PREVIEW_ROWS, getExportPreview } from "@/server/referrals/export";
import { STATUS_DOT, STATUS_LABEL } from "@/components/referral/status";
import { StatusBadge } from "@/components/referral/status-badge";
import { formatDate } from "@/components/referral/format";
import { inputClass, primaryButton } from "@/components/referral/ui";
import { Alert } from "@/components/ui/alert";
import { Card, CardHeader } from "@/components/ui/card";
import { DataTable, Td, Th, trClass } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterForm } from "@/components/ui/filter-form";
import { PageHeader } from "@/components/ui/page-header";
import { StatTile } from "@/components/ui/stat-tile";

const PERIOD_TABS: Array<{ id: ExportPeriod; label: string }> = [
  { id: "mingguan", label: "Mingguan" },
  { id: "bulanan", label: "Bulanan" },
  { id: "tahunan", label: "Tahunan" },
];

const BASIS_LABEL: Record<ExportBasis, string> = {
  lead: "Tanggal lead",
  verifikasi: "Tanggal terverifikasi",
};

const PREV_LABEL: Record<ExportPeriod, string> = {
  mingguan: "Minggu sebelumnya",
  bulanan: "Bulan sebelumnya",
  tahunan: "Tahun sebelumnya",
};
const NEXT_LABEL: Record<ExportPeriod, string> = {
  mingguan: "Minggu berikutnya",
  bulanan: "Bulan berikutnya",
  tahunan: "Tahun berikutnya",
};

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

const monthFmt = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });

function periodTitle(p: ExportParams): string {
  switch (p.period) {
    case "mingguan":
      return `Minggu ${formatDate(p.range.start)} – ${formatDate(p.range.end)}`;
    case "bulanan":
      return monthFmt.format(new Date(`${p.range.start}T00:00:00Z`));
    case "tahunan":
      return `Tahun ${p.range.start.slice(0, 4)}`;
  }
}

function hrefFor(p: Pick<ExportParams, "period" | "basis" | "anchor" | "status">): string {
  return `/ekspor?${exportSearchParams(p).toString()}`;
}

const stepLink =
  "inline-flex items-center gap-1 rounded-md border border-line-strong bg-white px-3 py-1.5 text-sm font-medium text-brand-800 transition-colors hover:border-brand-700 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700";

/** Referral export for reconciliation with head office (branch_manager, bbc). */
export default async function ExportPage({ searchParams }: PageProps<"/ekspor">) {
  const user = await requireAccess("/ekspor");
  const sp = await searchParams;
  const today = jakartaDate(new Date());
  const params = parseExportParams(
    { periode: first(sp.periode), tanggal: first(sp.tanggal), dasar: first(sp.dasar), status: first(sp.status) },
    today,
  );

  const preview = await getExportPreview(withUser, user.id, params);
  if (!preview) notFound();
  const { summary, rows } = preview;

  const prevAnchor = shiftAnchor(params.period, params.range, -1);
  const nextAnchor = shiftAnchor(params.period, params.range, 1);
  const hasNext = exportRange(params.period, nextAnchor).start <= today;
  const fileName = exportFileName(params);
  const downloadFields = Object.fromEntries(exportSearchParams(params));

  return (
    <section>
      <PageHeader
        title="Ekspor referral"
        description="Unduh data referral per minggu, bulan, atau tahun untuk rekonsiliasi dengan kantor pusat."
      />

      <nav aria-label="Jenis periode" className="flex border-b border-line">
        {PERIOD_TABS.map((tab) => (
          <Link
            key={tab.id}
            href={hrefFor({ ...params, period: tab.id })}
            aria-current={params.period === tab.id ? "page" : undefined}
            className={`-mb-px flex-1 border-b-2 px-2 py-2.5 text-center text-sm transition-colors sm:flex-none sm:px-4 ${
              params.period === tab.id
                ? "border-brand-800 font-semibold text-brand-800"
                : "border-transparent text-muted hover:text-brand-800"
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      <FilterForm
        key={`${params.period}|${params.anchor}|${params.basis}|${params.status ?? ""}`}
        className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-line bg-white p-3 shadow-card sm:grid-cols-3"
      >
        <input type="hidden" name="periode" value={params.period} />
        <label className="min-w-0 text-xs font-medium text-muted">
          Tanggal dalam periode
          <input type="date" name="tanggal" defaultValue={params.anchor} max={today} className={inputClass} />
        </label>
        <label className="min-w-0 text-xs font-medium text-muted">
          Dasar tanggal
          <select name="dasar" defaultValue={params.basis} className={inputClass}>
            {(Object.keys(BASIS_LABEL) as ExportBasis[]).map((b) => (
              <option key={b} value={b}>
                {BASIS_LABEL[b]}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 text-xs font-medium text-muted">
          Status
          <select name="status" defaultValue={params.status ?? ""} className={inputClass}>
            <option value="">Semua</option>
            {REFERRAL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      </FilterForm>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-ink first-letter:uppercase">{periodTitle(params)}</h2>
          <p className="text-sm text-muted">
            {formatDate(params.range.start)} s.d. {formatDate(params.range.end)} · berdasarkan{" "}
            {BASIS_LABEL[params.basis].toLowerCase()}
            {params.status ? ` · status ${STATUS_LABEL[params.status]}` : ""}
          </p>
        </div>
        <nav aria-label="Pilih periode" className="flex items-center gap-2">
          <Link href={hrefFor({ ...params, anchor: prevAnchor })} className={stepLink}>
            <ChevronLeft aria-hidden="true" className="size-4" />
            <span className="hidden sm:inline">{PREV_LABEL[params.period]}</span>
            <span className="sm:hidden">Sebelumnya</span>
          </Link>
          {hasNext && (
            <Link href={hrefFor({ ...params, anchor: nextAnchor })} className={stepLink}>
              <span className="hidden sm:inline">{NEXT_LABEL[params.period]}</span>
              <span className="sm:hidden">Berikutnya</span>
              <ChevronRight aria-hidden="true" className="size-4" />
            </Link>
          )}
        </nav>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Total referral" value={summary.total} accent="brand" />
        <StatTile
          label={
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={`size-1.5 rounded-full ${STATUS_DOT.TERVERIFIKASI}`} />
              {STATUS_LABEL.TERVERIFIKASI}
            </span>
          }
          value={summary.byStatus.TERVERIFIKASI}
          accent="success"
        />
        <StatTile
          label="Masih berjalan"
          value={summary.byStatus.LEAD + summary.byStatus.DIPROSES + summary.byStatus.BOOKED + summary.byStatus.REVISI}
          caption={`${summary.byStatus.BOOKED} menunggu verifikasi`}
        />
        <StatTile
          label="Reward bersih"
          value={summary.rewardPoints}
          caption={`poin · ${summary.byStatus.BATAL} batal`}
          accent="gold"
        />
      </div>

      {summary.truncated && (
        <div className="mt-4">
          <Alert tone="warning" title={`Lebih dari ${EXPORT_MAX_ROWS.toLocaleString("id-ID")} referral`}>
            File hanya berisi {EXPORT_MAX_ROWS.toLocaleString("id-ID")} baris pertama. Pilih periode yang lebih pendek.
          </Alert>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card className="h-fit lg:order-2">
          <CardHeader
            title="Unduh file"
            description={`CSV (UTF-8), bisa dibuka di Excel. ${EXPORT_HEADER.length} kolom, satu baris per referral.`}
          />
          {/* Plain GET form: the route answers with a file, so the page stays put. */}
          <form method="get" action="/api/ekspor/referral" className="space-y-4 p-4">
            {Object.entries(downloadFields).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Periode</dt>
                <dd className="text-right font-medium text-ink">{PERIOD_TABS.find((t) => t.id === params.period)?.label}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Jumlah baris</dt>
                <dd className="font-medium text-ink tabular-nums">{summary.total}</dd>
              </div>
              <div>
                <dt className="text-muted">Nama file</dt>
                <dd className="mt-0.5 font-mono text-xs break-all text-ink">{fileName}</dd>
              </div>
            </dl>
            <label className="flex items-start gap-2.5 rounded-md border border-line bg-canvas p-3 text-sm">
              <input
                type="checkbox"
                name="lengkap"
                value="1"
                className="mt-0.5 size-4 shrink-0 rounded border-line-strong accent-brand-800"
              />
              <span>
                <span className="font-medium text-ink">Sertakan data nasabah lengkap</span>
                <span className="mt-0.5 block text-xs text-muted">
                  No. HP, CIF, dan no. rekening tanpa disamarkan. Tanpa centang, hanya 4 digit akhir (••••1234).
                </span>
              </span>
            </label>
            <button type="submit" disabled={summary.total === 0} className={`${primaryButton} w-full text-sm`}>
              <Download aria-hidden="true" className="size-4" />
              Unduh CSV
            </button>
            <p className="flex items-start gap-1.5 text-xs text-muted">
              <ShieldAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              Setiap unduhan tercatat di audit log. Simpan file hanya di perangkat kantor.
            </p>
          </form>
        </Card>
        <section className="min-w-0 lg:order-1">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">Pratinjau</h2>
            {summary.total > 0 && (
              <span className="text-xs text-muted">
                {Math.min(rows.length, EXPORT_PREVIEW_ROWS)} dari {summary.total} baris
              </span>
            )}
          </div>
          {rows.length === 0 ? (
            <EmptyState
              icon={<FileSpreadsheet aria-hidden="true" className="size-5" />}
              title="Tidak ada referral di periode ini"
              description="Pilih periode lain, ganti dasar tanggal, atau ubah filter status."
            />
          ) : (
            <>
              <DataTable caption="Pratinjau data ekspor" minWidth="min-w-[48rem]">
                <thead>
                  <tr>
                    <Th>Tgl lead</Th>
                    <Th>Produk</Th>
                    <Th>Perujuk</Th>
                    <Th>Pemroses</Th>
                    <Th>No. rek</Th>
                    <Th>Status</Th>
                    <Th align="right">Poin</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className={trClass}>
                      <Td className="whitespace-nowrap">{formatDate(r.leadDate)}</Td>
                      <Td>
                        <Link
                          href={`/referral/${r.id}`}
                          className="font-medium text-brand-700 underline-offset-4 hover:underline"
                        >
                          {r.productName}
                        </Link>
                        {r.customerNickname && <span className="block text-xs text-muted">{r.customerNickname}</span>}
                      </Td>
                      <Td>
                        {r.referrerName}
                        <span className="block text-xs text-muted">{r.referrerPosition}</span>
                      </Td>
                      <Td>{r.processorName}</Td>
                      <Td className="font-mono text-xs text-muted">{r.accountNumber ?? "—"}</Td>
                      <Td>
                        <StatusBadge status={r.status} />
                      </Td>
                      <Td align="right">{r.rewardPoints}</Td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
              {summary.total > rows.length && (
                <p className="mt-2 text-xs text-subtle">
                  Pratinjau menampilkan {rows.length} baris pertama. File berisi semua {summary.total} baris.
                </p>
              )}
            </>
          )}
        </section>

      </div>
    </section>
  );
}
