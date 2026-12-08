import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  Gem,
  Medal,
  Minus,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { withUser } from "@/db/client";
import { initials, parsePeriodParam, type LeagueCode, type Movement } from "@/domain/reward";
import { addMonths, periodOf } from "@/lib/dates";
import { requireAccess } from "@/lib/auth/session";
import { getLeaderboard, type LeaderboardEntry, type TeamEntry } from "@/server/reward/leaderboard";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

/** League badges: icon + label, muted metal tones (no emoji, not colour alone). */
const LEAGUE_STYLE: Record<LeagueCode, { badge: string; icon: LucideIcon }> = {
  PERUNGGU: { badge: "bg-bronze-50 text-bronze-800 ring-bronze-200", icon: Medal },
  PERAK: { badge: "bg-slate-100 text-slate-700 ring-slate-300", icon: Medal },
  EMAS: { badge: "bg-gold-50 text-warning-800 ring-gold-100", icon: Medal },
  BERLIAN: { badge: "bg-brand-50 text-brand-800 ring-brand-100", icon: Gem },
};

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function monthLabel(period: string): string {
  return new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${period}T00:00:00Z`),
  );
}

const toParam = (period: string) => period.slice(0, 7);

function Avatar({ name, tone = "default", size = "md" }: { name: string; tone?: "default" | "top"; size?: "md" | "lg" }) {
  const dims = size === "lg" ? "size-14 text-lg" : "size-9 text-sm";
  const color = tone === "top" ? "bg-brand-800 text-white" : "bg-brand-50 text-brand-800";
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${dims} ${color}`}
    >
      {initials(name)}
    </span>
  );
}

function MovementTag({ m }: { m: Movement }) {
  switch (m.kind) {
    case "up":
      return (
        <span className="inline-flex items-center text-xs font-semibold text-success-700" title={`Naik ${m.by} peringkat`}>
          <ArrowUp aria-hidden="true" className="size-3" />
          <span className="sr-only">Naik </span>
          {m.by}
        </span>
      );
    case "down":
      return (
        <span className="inline-flex items-center text-xs font-semibold text-danger-700" title={`Turun ${m.by} peringkat`}>
          <ArrowDown aria-hidden="true" className="size-3" />
          <span className="sr-only">Turun </span>
          {m.by}
        </span>
      );
    case "new":
      return (
        <span className="rounded-full bg-brand-50 px-1.5 text-[10px] font-semibold tracking-wide text-brand-800 ring-1 ring-brand-100 ring-inset">
          BARU
        </span>
      );
    case "same":
      return (
        <span className="text-subtle" title="Peringkat tetap">
          <Minus aria-hidden="true" className="size-3" />
          <span className="sr-only">Peringkat tetap</span>
        </span>
      );
  }
}

function Streak({ months }: { months: number }) {
  if (months < 2) return null;
  return (
    <span
      className="inline-flex items-center gap-0.5 rounded-full bg-warning-50 px-1.5 py-0.5 text-[11px] font-semibold text-warning-700 ring-1 ring-gold-100 ring-inset"
      title={`${months} bulan berturut-turut dapat poin`}
    >
      <Flame aria-hidden="true" className="size-3" />
      {months} bln
    </span>
  );
}

/** Display order 2-1-3; heights express rank. Metal colours are muted, gold reserved for first. */
const PODIUM = [
  { place: 2, height: "h-20", block: "bg-slate-300", text: "text-slate-700", medal: "text-slate-400", delay: "[animation-delay:80ms]" },
  { place: 1, height: "h-28", block: "bg-gold-500", text: "text-brand-950", medal: "text-gold-500", delay: "[animation-delay:0ms]" },
  { place: 3, height: "h-14", block: "bg-bronze-400", text: "text-bronze-900", medal: "text-bronze-400", delay: "[animation-delay:160ms]" },
] as const;

function Podium({ entries }: { entries: LeaderboardEntry[] }) {
  const scorers = entries.filter((e) => e.points > 0);
  if (scorers.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-brand-100">
        Belum ada poin di periode ini. Referral pertama yang terverifikasi akan membuka papan.
      </p>
    );
  }
  return (
    <div className="flex items-end justify-center gap-3 pt-6 sm:gap-6">
      {PODIUM.map((slot) => {
        const e = scorers[slot.place - 1];
        return (
          <div key={slot.place} className={`bx-rise flex w-28 flex-col items-center sm:w-40 ${slot.delay}`}>
            {e ? (
              <>
                {slot.place === 1 ? (
                  <Crown aria-hidden="true" className="mb-1 size-6 text-gold-500" />
                ) : (
                  <Medal aria-hidden="true" className={`mb-1 size-5 ${slot.medal}`} />
                )}
                <Avatar name={e.name} size="lg" tone="top" />
                <p className="mt-2 w-full truncate text-center text-sm font-semibold text-white">{e.name}</p>
                <p className="w-full truncate text-center text-xs text-brand-100">{e.positionName}</p>
                <p className="mt-1 text-lg font-semibold text-white tabular-nums">
                  {e.points} <span className="text-xs font-normal text-brand-100">poin</span>
                </p>
              </>
            ) : (
              <p className="text-xs text-brand-100/60">—</p>
            )}
            <div
              className={`mt-2 flex w-full items-start justify-center rounded-t-md pt-2 text-2xl font-semibold ${slot.height} ${slot.block} ${slot.text}`}
            >
              <span className="sr-only">Peringkat </span>
              {slot.place}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LeagueBar({ e }: { e: LeaderboardEntry }) {
  const style = LEAGUE_STYLE[e.league.code];
  const Icon = style.icon;
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <span
        className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase ring-1 ring-inset ${style.badge}`}
      >
        <Icon aria-hidden="true" className="size-3" />
        {e.league.label}
      </span>
      {e.league.next ? (
        <span className="flex flex-1 items-center gap-2">
          <span
            className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"
            role="progressbar"
            aria-valuenow={e.league.percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Menuju liga ${e.league.next.label}`}
          >
            <span className="bx-grow block h-full rounded-full bg-brand-700" style={{ width: `${e.league.percent}%` }} />
          </span>
          <span className="hidden text-[11px] text-muted sm:inline">
            {e.league.next.pointsNeeded} lagi ke {e.league.next.label}
          </span>
        </span>
      ) : (
        <span className="text-[11px] font-medium text-brand-700">Liga tertinggi</span>
      )}
    </div>
  );
}

function Ranking({ entries }: { entries: LeaderboardEntry[] }) {
  if (entries.length === 0) {
    return <EmptyState compact title="Belum ada personel" />;
  }
  return (
    <ol className="divide-y divide-line">
      {entries.map((e) => {
        const top = e.points > 0 && e.rank <= 3;
        return (
          <li
            key={e.userId}
            className={`flex items-center gap-3 px-4 py-3 ${top ? "bg-gold-50/40" : ""} ${e.points <= 0 ? "text-muted" : ""}`}
          >
            <span
              className={`w-7 text-center text-base font-semibold tabular-nums ${top ? "text-brand-800" : "text-subtle"}`}
            >
              {e.rank}
            </span>
            <Avatar name={e.name} tone={top ? "top" : "default"} />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="truncate font-medium text-ink">{e.name}</span>
                <MovementTag m={e.movement} />
                <Streak months={e.streak} />
              </p>
              <p className="truncate text-xs text-muted">
                {e.positionName} · {e.verified} referral terverifikasi
              </p>
              <LeagueBar e={e} />
            </div>
            <span className="shrink-0 text-right">
              <span className="block text-lg font-semibold text-ink tabular-nums">{e.points}</span>
              <span className="text-[10px] font-medium tracking-wide text-subtle uppercase">poin</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function TeamBattle({ teams }: { teams: TeamEntry[] }) {
  const max = Math.max(1, ...teams.map((t) => t.points));
  return (
    <ul className="space-y-4 p-4">
      {teams.map((t, i) => {
        const lead = i === 0 && t.points > 0;
        return (
          <li key={t.positionCode}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                {lead && <Trophy aria-hidden="true" className="size-3.5 text-gold-600" />}
                {t.positionName}
              </span>
              <span className="tabular-nums">
                <span className="font-semibold text-ink">{t.points}</span>
                <span className="text-xs text-muted">
                  {" "}
                  · {t.members} org · rata-rata {t.average}
                </span>
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line">
              <div
                className={`bx-grow h-full rounded-full ${lead ? "bg-gold-500" : "bg-brand-700"}`}
                style={{ width: `${Math.max(0, (t.points / max) * 100)}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: React.ReactNode }) {
  return (
    <div className="rounded-md border border-white/10 bg-brand-950/40 p-3">
      <dt className="text-xs font-medium text-brand-100">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold text-white tabular-nums">{value}</dd>
      {hint && <dd className="text-xs text-brand-100">{hint}</dd>}
    </div>
  );
}

const periodLink =
  "inline-flex items-center gap-1 rounded-md border border-white/20 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500";

export default async function RewardLeaderboardPage({ searchParams }: PageProps<"/reward/rekap">) {
  const user = await requireAccess("/reward/rekap");
  const sp = await searchParams;
  const currentPeriod = periodOf(new Date());
  const requested = parsePeriodParam(first(sp.periode));
  const period = requested && requested <= currentPeriod ? requested : currentPeriod;

  const lb = await getLeaderboard(withUser, user.id, period);
  if (!lb) notFound();

  const { branch } = lb;
  const delta = branch.points - branch.previousPoints;
  const conversion = branch.leads > 0 ? Math.round((branch.verified / branch.leads) * 100) : 0;
  const nextPeriod = addMonths(period, 1);

  return (
    <section className="mx-auto max-w-6xl">
      <div className="overflow-hidden rounded-lg bg-brand-900 p-4 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-xs font-semibold tracking-widest text-gold-500 uppercase">
              <Trophy aria-hidden="true" className="size-3.5" />
              Papan peringkat
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-white sm:text-3xl">
              Performa <span className="capitalize">{monthLabel(period)}</span>
            </h1>
          </div>
          <nav aria-label="Pilih periode" className="flex items-center gap-2">
            <Link href={`/reward/rekap?periode=${toParam(lb.previousPeriod)}`} className={periodLink}>
              <ChevronLeft aria-hidden="true" className="size-4" />
              Sebelumnya
            </Link>
            {period < currentPeriod && (
              <Link href={`/reward/rekap?periode=${toParam(nextPeriod)}`} className={periodLink}>
                Berikutnya
                <ChevronRight aria-hidden="true" className="size-4" />
              </Link>
            )}
          </nav>
        </div>

        <Podium entries={lb.entries} />

        <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-white/10 pt-5 sm:grid-cols-4">
          <Stat
            label="Total poin cabang"
            value={branch.points}
            hint={
              delta === 0 ? "sama dengan bulan lalu" : delta > 0 ? `naik ${delta} dari bulan lalu` : `turun ${-delta} dari bulan lalu`
            }
          />
          <Stat label="Referral terverifikasi" value={branch.verified} hint={`${branch.cancelled} batal`} />
          <Stat label="Lead baru" value={branch.leads} hint={`konversi ${conversion}%`} />
          <Stat
            label="Personel menyumbang poin"
            value={`${branch.contributors}/${branch.activeStaff}`}
            hint={
              <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white/15">
                <span
                  className="bx-grow block h-full rounded-full bg-gold-500"
                  style={{ width: `${branch.activeStaff ? (branch.contributors / branch.activeStaff) * 100 : 0}%` }}
                />
              </span>
            }
          />
        </dl>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card>
          <CardHeader
            title="Peringkat personel"
            description="Poin = hak reward bulan ini dikurangi clawback. Liga: Perunggu 0 · Perak 20 · Emas 50 · Berlian 100 poin."
          />
          <Ranking entries={lb.entries} />
        </Card>

        <aside className="space-y-6">
          <Card>
            <CardHeader title="Adu tim per jabatan" description="Total poin per jabatan bulan ini." />
            <TeamBattle teams={lb.teams} />
          </Card>
          <Card>
            <CardHeader title="Produk penyumbang poin" />
            {lb.products.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted">Belum ada produk yang menyumbang poin.</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {lb.products.map((p) => (
                  <li key={p.productId} className="flex items-baseline justify-between gap-2 px-4 py-2.5">
                    <span className="font-medium text-ink">{p.productName}</span>
                    <span className="shrink-0 tabular-nums">
                      <span className="font-semibold text-ink">{p.points}</span>
                      <span className="text-xs text-muted"> poin · {p.verified} ref</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>
    </section>
  );
}
