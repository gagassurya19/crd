import Link from "next/link";
import { notFound } from "next/navigation";
import { withUser } from "@/db/client";
import { requireAccess } from "@/lib/auth/session";
import { listDisputes, type DisputeItem } from "@/server/referrals/dashboard";
import { StatusBadge } from "@/components/referral/status-badge";
import { formatDate, formatDateTime } from "@/components/referral/format";
import { DecideDispute } from "./decide-dispute";
import { Scale } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";

const DECISION_LABEL = {
  TERBUKA: "Terbuka",
  TETAP_PERUJUK_PERTAMA: "Tetap ke perujuk pertama",
  DIPINDAH_KE_PENGAJU: "Dipindah ke pengaju",
} as const;

function DisputeSummary({ d }: { d: DisputeItem }) {
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <Link
          href={`/referral/${d.referralId}`}
          className="min-w-0 font-medium text-brand-800 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        >
          {d.productName}
          {d.customerNickname ? ` · ${d.customerNickname}` : ""}
        </Link>
        <StatusBadge status={d.referralStatus} />
      </div>
      <p className="mt-0.5 font-mono text-xs text-muted">
        {[d.phoneMasked && `HP ${d.phoneMasked}`, d.cifMasked && `CIF ${d.cifMasked}`].filter(Boolean).join(" · ")}
      </p>
      <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted">Perujuk pertama</dt>
          <dd>
            {d.referrerName} · lead {formatDate(d.leadDate)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Pengaju</dt>
          <dd>
            {d.claimantName} · {formatDateTime(d.createdAt)}
          </dd>
        </div>
      </dl>
      <p className="mt-3 rounded-md bg-canvas px-3 py-2 text-sm">
        <span className="text-xs font-medium text-muted">Alasan pengaju: </span>
        {d.reason}
      </p>
    </>
  );
}

export default async function DisputesPage() {
  const user = await requireAccess("/sengketa");
  const data = await listDisputes(withUser, user.id);
  if (!data) notFound();

  return (
    <section className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Sengketa"
        description={`${data.open.length} sengketa terbuka · klaim perujuk atas lead yang tercatat duplikat.`}
      />

      {data.open.length === 0 ? (
        <EmptyState
          icon={<Scale aria-hidden="true" className="size-5" />}
          title="Tidak ada sengketa terbuka"
          description="Sengketa baru muncul di sini saat staf mengajukan klaim atas lead duplikat."
        />
      ) : (
        <ul className="space-y-4">
          {data.open.map((d) => (
            <li key={d.id} className="rounded-lg border border-line border-l-4 border-l-gold-500 bg-white p-4 shadow-card">
              <DisputeSummary d={d} />
              <DecideDispute
                disputeId={d.id}
                referrerName={d.referrerName}
                claimantName={d.claimantName}
                canMove={d.referralStatus !== "TERVERIFIKASI" && d.referralStatus !== "BATAL"}
              />
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-10 mb-3 text-sm font-semibold text-ink">Keputusan terakhir</h2>
      {data.decided.length === 0 ? (
        <p className="text-sm text-muted">Belum ada keputusan.</p>
      ) : (
        <ul className="space-y-3">
          {data.decided.map((d) => (
            <li key={d.id} className="rounded-lg border border-line bg-white p-4 shadow-card">
              <DisputeSummary d={d} />
              <p className="mt-3 rounded-md border border-brand-100 bg-brand-50 px-3 py-2 text-sm text-brand-900">
                <span className="font-semibold">{DECISION_LABEL[d.status]}</span>
                {d.decidedByName && ` oleh ${d.decidedByName}`}
                {d.decidedAt && ` · ${formatDateTime(d.decidedAt)}`}
                {d.decisionNote && <span className="block text-ink">Catatan: {d.decisionNote}</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
