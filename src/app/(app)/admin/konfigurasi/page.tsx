import { notFound } from "next/navigation";
import { withUser } from "@/db/client";
import { isConfigKey } from "@/domain/admin";
import { requireAccess } from "@/lib/auth/session";
import { getConfig } from "@/server/admin/service";
import { ConfigForm } from "./config-form";
import { ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";

/** Settings grouped by topic; keys not listed fall into "Lainnya". */
const GROUPS: ReadonlyArray<{ title: string; description: string; keys: readonly string[] }> = [
  {
    title: "Reward",
    description: "Nilai awal untuk produk baru. Produk yang sudah ada memakai aturannya sendiri.",
    keys: ["default_reward_points", "default_referrer_share", "default_processor_share", "default_retention_months"],
  },
  {
    title: "Lampiran bukti",
    description: "Batas unggahan bukti per referral.",
    keys: ["upload_allowed_mime_types", "upload_max_bytes", "upload_max_files_per_referral"],
  },
  {
    title: "Verifikasi",
    description: "Batas waktu antrean sebelum ditandai lewat SLA.",
    keys: ["verification_sla_business_days"],
  },
];

const UNIT: Record<string, string> = {
  verification_sla_business_days: "hari kerja",
  upload_max_bytes: "byte",
  upload_max_files_per_referral: "file",
  default_reward_points: "poin",
  default_referrer_share: "%",
  default_processor_share: "%",
  default_retention_months: "bulan",
};

function formatBytes(value: unknown): string | null {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n >= 1024 * 1024 ? `${+(n / (1024 * 1024)).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;
}

const LABEL: Record<string, string> = {
  verification_sla_business_days: "SLA verifikasi (hari kerja)",
  upload_max_bytes: "Ukuran maksimal lampiran (byte)",
  upload_max_files_per_referral: "Jumlah maksimal lampiran per referral",
  upload_allowed_mime_types: "Tipe lampiran yang diizinkan",
  default_reward_points: "Poin default produk baru",
  default_referrer_share: "Porsi default perujuk (%)",
  default_processor_share: "Porsi default pemroses (%)",
  default_retention_months: "Masa retensi default produk baru (bulan)",
};

export default async function Page() {
  const user = await requireAccess("/admin/konfigurasi");
  const cfg = await getConfig(withUser, user.id);
  if (!cfg) notFound();

  const byKey = new Map(cfg.settings.map((s) => [s.key, s]));
  const grouped = new Set(GROUPS.flatMap((g) => g.keys));
  const groups = [
    ...GROUPS.map((g) => ({ ...g, items: g.keys.flatMap((k) => byKey.get(k) ?? []) })),
    { title: "Lainnya", description: "", items: cfg.settings.filter((s) => !grouped.has(s.key)) },
  ].filter((g) => g.items.length > 0);

  return (
    <section className="space-y-6">
      <PageHeader title="Konfigurasi" description="Parameter aplikasi, pemetaan peran, dan routing verifikator." />

      <Card className="overflow-hidden">
        <CardHeader
          title="Pengaturan aplikasi"
          description="Setiap nilai disimpan sendiri-sendiri dan tercatat di audit log."
        />
        {groups.map((g) => (
          <section key={g.title} aria-labelledby={`grp-${g.title}`} className="border-t border-line first:border-t-0">
            <div className="bg-canvas px-5 py-2.5">
              <h3 id={`grp-${g.title}`} className="text-xs font-semibold tracking-wider text-muted uppercase">
                {g.title}
              </h3>
              {g.description && <p className="text-xs text-subtle">{g.description}</p>}
            </div>
            <ul className="divide-y divide-line">
              {g.items.map((s) => {
                const label = LABEL[s.key] ?? s.key;
                const showDescription =
                  s.description && s.description.trim().toLowerCase() !== label.toLowerCase();
                const size = s.key === "upload_max_bytes" ? formatBytes(s.value) : null;
                return (
                  <li
                    key={s.key}
                    className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:justify-between md:gap-8"
                  >
                    <div className="min-w-0 md:flex-1">
                      <p className="text-sm font-medium text-ink">{label}</p>
                      {showDescription && <p className="mt-0.5 text-xs text-muted">{s.description}</p>}
                      {size && <p className="mt-0.5 text-xs text-muted">Saat ini setara {size}.</p>}
                    </div>
                    <div className="md:w-96 md:shrink-0">
                      {isConfigKey(s.key) ? (
                        <ConfigForm configKey={s.key} value={s.value} label={label} unit={UNIT[s.key]} />
                      ) : (
                        <p className="font-mono text-sm">{JSON.stringify(s.value)}</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Jabatan dan peran"
            description="Hanya tampilan; perubahan pemetaan peran di luar cakupan Fase 1."
          />
          <ul className="divide-y divide-line text-sm">
            {cfg.positions.map((p) => (
              <li key={p.code} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5">
                <span className="font-medium text-ink">{p.name}</span>
                <span className="flex flex-wrap gap-1">
                  {p.roles.map((role) => (
                    <span
                      key={role}
                      className="rounded-full bg-brand-50 px-2 py-0.5 font-mono text-[11px] text-brand-800 ring-1 ring-brand-100 ring-inset"
                    >
                      {role}
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardHeader title="Routing verifikator" />
          <ul className="divide-y divide-line text-sm">
            {cfg.routing.map((r) => (
              <li key={r.processorPosition} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="text-ink">Pemroses {r.processorPosition}</span>
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <ArrowRight aria-hidden="true" className="size-3.5" />
                  diverifikasi <span className="font-medium text-ink">{r.verifierPosition}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="border-t border-line px-4 py-3 text-sm text-muted">
            Urutan cadangan jika verifikator default adalah perujuk atau pemroses:{" "}
            <span className="font-medium text-ink">{cfg.fallbacks.map((f) => f.position).join(" → ")}</span>
          </p>
        </Card>
      </div>
    </section>
  );
}
