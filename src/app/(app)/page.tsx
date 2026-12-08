import Link from "next/link";
import { withUser } from "@/db/client";
import { REFERRAL_STATUSES } from "@/domain/referral";
import { requireUser } from "@/lib/auth/session";
import { listMyReferrals, referralSummary, type ReferralListItem } from "@/server/referrals/queries";
import { getMyReward } from "@/server/reward/my-reward";
import { periodOf } from "@/lib/dates";
import { ArrowRight, ChevronRight, ClipboardCheck, FilePlus2, Gift, ListChecks, Scale } from "lucide-react";
import { STATUS_DOT, STATUS_LABEL } from "@/components/referral/status";
import { StatusBadge } from "@/components/referral/status-badge";
import { formatDate } from "@/components/referral/format";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { primaryButton, secondaryButton } from "@/components/referral/ui";
import { PageHeader } from "@/components/ui/page-header";
import { Alert } from "@/components/ui/alert";

function StatusGrid({
  counts,
  tab,
  highlightStatuses = [],
}: {
  counts: Record<(typeof REFERRAL_STATUSES)[number], number>;
  tab: "perujuk" | "pemroses";
  highlightStatuses?: readonly (typeof REFERRAL_STATUSES)[number][];
}) {
  return (
    <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
      {REFERRAL_STATUSES.map((s) => {
        const activeAlert = highlightStatuses.includes(s) && counts[s] > 0;
        return (
          <li key={s}>
            <Link
              href={`/referral?tab=${tab}&status=${s}`}
              className={`block rounded-lg border bg-white p-3 shadow-card transition-colors hover:border-brand-600 hover:bg-brand-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                activeAlert ? "border-gold-500 ring-1 ring-gold-500" : "border-line"
              }`}
            >
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
                <span aria-hidden="true" className={`size-1.5 rounded-full ${STATUS_DOT[s]}`} />
                {STATUS_LABEL[s]}
              </span>
              <span className="mt-1 block text-2xl font-semibold text-ink tabular-nums">{counts[s]}</span>
              {activeAlert && <span className="text-xs font-medium text-warning-700">Perlu tindakan</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** What each status means, for staff who only record leads (Security, OB, Driver). */
const STATUS_HINT: Record<(typeof REFERRAL_STATUSES)[number], string> = {
  LEAD: "Tercatat, menunggu diambil pemroses",
  DIPROSES: "Pemroses sedang membuka produk",
  BOOKED: "Produk terbuka, menunggu verifikasi",
  REVISI: "Verifikator minta perbaikan bukti",
  TERVERIFIKASI: "Sah, poin reward masuk",
  BATAL: "Dibatalkan, tidak dihitung",
};

function RecentReferrals({ items }: { items: ReferralListItem[] }) {
  return (
    <Card>
      <CardHeader
        title="Referral terbaru"
        description="Lima referral terakhir yang Anda rujuk."
        actions={
          <Link
            href="/referral"
            className="inline-flex items-center gap-0.5 rounded-sm text-xs font-medium text-brand-700 hover:text-brand-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            Lihat semua
            <ChevronRight aria-hidden="true" className="size-3.5" />
          </Link>
        }
      />
      {items.length === 0 ? (
        <div className="p-4">
          <EmptyState
            compact
            icon={<ListChecks aria-hidden="true" className="size-5" />}
            title="Belum ada referral"
            description="Catat nasabah pertama yang Anda rujuk ke produk cabang."
          />
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((r) => (
            <li key={r.id}>
              <Link
                href={`/referral/${r.id}`}
                className="group flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-brand-50/50 focus-visible:bg-brand-50 focus-visible:outline-none"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">
                    {r.productName}
                    {r.customerNickname ? ` · ${r.customerNickname}` : ""}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {formatDate(r.leadDate)} · Pemroses: {r.processorName}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <StatusBadge status={r.status} />
                  <ChevronRight
                    aria-hidden="true"
                    className="hidden size-4 text-subtle transition-transform group-hover:translate-x-0.5 sm:block"
                  />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function RewardCard({ reward }: { reward: Awaited<ReturnType<typeof getMyReward>> }) {
  const { league } = reward;
  return (
    <Card>
      <CardHeader title="Reward bulan ini" />
      <div className="p-4">
        <p className="flex items-baseline gap-1.5">
          <span className="text-3xl font-semibold text-ink tabular-nums">{reward.netPoints}</span>
          <span className="text-sm text-muted">poin bersih</span>
        </p>
        <p className="mt-3 flex items-center justify-between text-xs">
          <span className="font-medium text-ink">Liga {league.label}</span>
          <span className="text-muted">
            {league.next ? `${league.next.pointsNeeded} poin lagi ke ${league.next.label}` : "Liga tertinggi"}
          </span>
        </p>
        <div
          className="mt-1.5 h-2 overflow-hidden rounded-full bg-line"
          role="progressbar"
          aria-valuenow={league.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={league.next ? `Menuju liga ${league.next.label}` : "Liga tertinggi"}
        >
          <div className="h-full rounded-full bg-gold-500" style={{ width: `${league.percent}%` }} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-3 text-xs">
          <div>
            <dt className="text-muted">Hak poin</dt>
            <dd className="mt-0.5 text-base font-semibold text-success-700 tabular-nums">+{reward.earnedPoints}</dd>
          </div>
          <div>
            <dt className="text-muted">Clawback</dt>
            <dd
              className={`mt-0.5 text-base font-semibold tabular-nums ${reward.clawbackPoints !== 0 ? "text-danger-700" : "text-ink"}`}
            >
              {reward.clawbackPoints}
            </dd>
          </div>
        </dl>
        <Link href="/reward" className={`${secondaryButton} mt-4 w-full text-sm`}>
          <Gift aria-hidden="true" className="size-4" />
          Rincian reward
        </Link>
      </div>
    </Card>
  );
}

function StatusGuide() {
  return (
    <Card>
      <CardHeader title="Arti status" description="Perjalanan referral sampai jadi poin." />
      <ol className="space-y-3 p-4">
        {REFERRAL_STATUSES.map((s) => (
          <li key={s} className="flex gap-3 text-xs">
            <span aria-hidden="true" className={`mt-1 size-2 shrink-0 rounded-full ${STATUS_DOT[s]}`} />
            <span>
              <span className="font-semibold text-ink">{STATUS_LABEL[s]}</span>
              <span className="block text-muted">{STATUS_HINT[s]}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export default async function HomePage() {
  const user = await requireUser();
  const [summary, recent, reward] = await Promise.all([
    referralSummary(withUser, user.id),
    listMyReferrals(withUser, user.id, { tab: "perujuk" }),
    getMyReward(withUser, user.id, periodOf(new Date())),
  ]);

  const firstName = user.name.split(/\s+/)[0];

  return (
    <section>
      <PageHeader
        title={`Halo, ${firstName}`}
        description={`${user.positionName} · ringkasan referral Anda hari ini.`}
        actions={
          <>
            <Link href="/reward" className={`${secondaryButton} text-sm`}>
              <Gift aria-hidden="true" className="size-4" />
              Reward saya
            </Link>
            {/* Desktop already has "Catat lead" in the top bar. */}
            <Link href="/referral/baru" className={`${primaryButton} text-sm md:hidden`}>
              <FilePlus2 aria-hidden="true" className="size-4" />
              Catat lead
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          {(summary.isVerifier || (summary.isBranchManager && summary.openDisputes > 0)) && (
            <div className="mb-8 space-y-3">
              <h2 className="text-sm font-semibold text-ink">Perlu tindakan</h2>
              {summary.isVerifier && (
                <Link
                  href="/verifikasi"
                  className={`flex items-center gap-4 rounded-lg border bg-white p-4 shadow-card transition-colors hover:border-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 ${
                    summary.overdueQueue > 0 ? "border-red-200 border-l-4 border-l-danger-700" : "border-line"
                  }`}
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-700">
                    <ClipboardCheck aria-hidden="true" className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink">Antrean verifikasi</p>
                    <p className="text-sm text-muted">
                      {summary.queue === 0 ? "Tidak ada referral menunggu" : `${summary.queue} menunggu verifikasi Anda`}
                      {summary.overdueQueue > 0 && (
                        <span className="font-medium text-danger-700"> · {summary.overdueQueue} lewat SLA</span>
                      )}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-brand-700">
                    Buka
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </span>
                </Link>
              )}
              {summary.isBranchManager && summary.openDisputes > 0 && (
                <Alert
                  tone="warning"
                  title={`${summary.openDisputes} sengketa terbuka menunggu keputusan`}
                  action={
                    <Link
                      href="/sengketa"
                      className="inline-flex items-center gap-1 rounded-sm text-sm font-medium text-warning-800 underline-offset-4 hover:underline"
                    >
                      <Scale aria-hidden="true" className="size-4" />
                      Putuskan
                    </Link>
                  }
                />
              )}
            </div>
          )}

          {summary.isProcessor && (
            <div className="mb-8">
              <h2 className="text-sm font-semibold text-ink">Tugas pemroses</h2>
              <p className="text-xs text-muted">Referral yang Anda proses. Lead dan revisi yang ditandai perlu ditindaklanjuti.</p>
              <StatusGrid
                counts={summary.asProcessor}
                tab="pemroses"
                highlightStatuses={["LEAD", "REVISI"]}
              />
            </div>
          )}

          <h2 className="text-sm font-semibold text-ink">Referral saya (sebagai perujuk)</h2>
          <p className="text-xs text-muted">Pilih status untuk melihat daftarnya.</p>
          <StatusGrid counts={summary.asReferrer} tab="perujuk" />

          <div className="mt-8">
            <RecentReferrals items={recent.slice(0, 5)} />
          </div>
        </div>

        <aside className="min-w-0 space-y-6">
          <RewardCard reward={reward} />
          <StatusGuide />
        </aside>
      </div>
    </section>
  );
}
