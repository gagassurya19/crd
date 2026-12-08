import Link from "next/link";
import { withUser } from "@/db/client";
import { parsePeriodParam } from "@/domain/reward";
import { addMonths, periodOf } from "@/lib/dates";
import { requireUser } from "@/lib/auth/session";
import { getMyReward } from "@/server/reward/my-reward";
import { formatDateTime } from "@/components/referral/format";
import { ChevronLeft, ChevronRight, Gift, MinusCircle, PlusCircle } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { StatTile } from "@/components/ui/stat-tile";
import { secondaryButtonSm } from "@/components/referral/ui";

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function monthLabel(period: string): string {
  return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${period}T00:00:00Z`),
  );
}

const toParam = (period: string) => period.slice(0, 7);

export default async function MyRewardPage({ searchParams }: PageProps<"/reward">) {
  const user = await requireUser();
  const sp = await searchParams;
  const currentPeriod = periodOf(new Date());
  const requested = parsePeriodParam(first(sp.periode));
  const period = requested && requested <= currentPeriod ? requested : currentPeriod;

  const summary = await getMyReward(withUser, user.id, period);
  const nextPeriod = addMonths(period, 1);

  return (
    <section className="mx-auto max-w-4xl">
      <PageHeader
        title="Reward saya"
        description={<span className="capitalize">Periode {monthLabel(period)}</span>}
        actions={
          <nav aria-label="Pilih periode" className="flex items-center gap-2">
            <Link href={`/reward?periode=${toParam(summary.previousPeriod)}`} className={secondaryButtonSm}>
              <ChevronLeft aria-hidden="true" className="size-4" />
              Sebelumnya
            </Link>
            {period < currentPeriod && (
              <Link href={`/reward?periode=${toParam(nextPeriod)}`} className={secondaryButtonSm}>
                Berikutnya
                <ChevronRight aria-hidden="true" className="size-4" />
              </Link>
            )}
          </nav>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatTile
          label="Total poin bersih"
          value={summary.netPoints}
          accent="gold"
          caption={
            <>
              Liga <span className="font-semibold text-ink">{summary.league.label}</span>
              {summary.league.next
                ? ` · ${summary.league.next.pointsNeeded} poin lagi ke ${summary.league.next.label}`
                : " · Liga tertinggi"}
            </>
          }
        />
        <StatTile
          label="Hak poin"
          value={<span className="text-success-700">+{summary.earnedPoints}</span>}
          icon={<PlusCircle aria-hidden="true" className="size-4" />}
          caption="Dari referral terverifikasi"
        />
        <StatTile
          label="Clawback"
          value={<span className={summary.clawbackPoints !== 0 ? "text-danger-700" : ""}>{summary.clawbackPoints}</span>}
          icon={<MinusCircle aria-hidden="true" className="size-4" />}
          caption="Pembatalan dalam masa retensi"
        />
      </div>

      <h2 className="mt-8 mb-3 text-sm font-semibold text-ink">Rincian per referral</h2>
      {summary.entries.length === 0 ? (
        <EmptyState
          icon={<Gift aria-hidden="true" className="size-5" />}
          title="Belum ada poin"
          description="Belum ada poin tercatat pada periode ini. Poin masuk setelah referral terverifikasi."
        />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-white shadow-card">
          {summary.entries.map((e) => {
            const isClawback = e.entryType === "CLAWBACK";
            return (
              <li key={e.id}>
                <Link
                  href={`/referral/${e.referralId}`}
                  className="flex items-start justify-between gap-3 px-4 py-3 transition-colors hover:bg-brand-50/50 focus-visible:bg-brand-50 focus-visible:outline-none"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">
                      {e.productName}
                      {e.customerNickname ? ` · ${e.customerNickname}` : ""}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-muted">
                      {[e.phoneMasked && `HP ${e.phoneMasked}`, e.cifMasked && `CIF ${e.cifMasked}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {e.role === "PERUJUK" ? "Sebagai perujuk" : "Sebagai pemroses"} ({e.sharePercent}%) ·{" "}
                      {formatDateTime(e.createdAt)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span
                      className={`block text-base font-semibold tabular-nums ${
                        isClawback ? "text-danger-700" : "text-success-700"
                      }`}
                    >
                      {e.points > 0 ? `+${e.points}` : e.points} poin
                    </span>
                    <span
                      className={`mt-0.5 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ${
                        isClawback
                          ? "bg-danger-50 text-danger-700 ring-red-200"
                          : "bg-success-50 text-success-700 ring-emerald-200"
                      }`}
                    >
                      {isClawback ? (
                        <MinusCircle aria-hidden="true" className="size-3" />
                      ) : (
                        <PlusCircle aria-hidden="true" className="size-3" />
                      )}
                      {isClawback ? "Clawback" : "Hak"}
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
