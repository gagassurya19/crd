import { notFound } from "next/navigation";
import { withUser } from "@/db/client";
import { requireUser } from "@/lib/auth/session";
import { getNextVerificationQueue, getReferralDetail, listProcessors } from "@/server/referrals/queries";
import { StatusBadge } from "@/components/referral/status-badge";
import { STATUS_LABEL } from "@/components/referral/status";
import { formatDate, formatDateTime } from "@/components/referral/format";
import { getAttachmentPanel } from "@/server/attachments/service";
import { ReferralActions } from "./referral-actions";
import { Attachments } from "./attachments";
import { ReassignVerifier } from "./reassign-verifier";
import { listVerifierCandidates } from "@/server/referrals/dashboard";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { STATUS_DOT } from "@/components/referral/status";

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className={`mt-0.5 break-words ${value ? "text-ink" : "text-subtle"}`}>{value || "—"}</dd>
    </div>
  );
}

export default async function ReferralDetailPage({ params, searchParams }: PageProps<"/referral/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const uploadFailed = sp.lampiran === "gagal";
  const autoOpenBook = sp.aksi === "booked";
  const from = sp.from === "verifikasi" ? "verifikasi" : sp.from === "dashboard" ? "dashboard" : "referral";
  // Hidden by RLS and missing look the same: never reveal that a referral exists.
  const r = await getReferralDetail(withUser, user.id, id);
  if (!r) notFound();
  const processors = r.actions.includes("T3") ? await listProcessors(withUser, user.id) : [];
  const panel = await getAttachmentPanel(withUser, user.id, r.id);
  // Empty unless the viewer is a Branch Manager and the referral is BOOKED.
  const verifierCandidates = r.status === "BOOKED" ? await listVerifierCandidates(withUser, user.id, r.id) : [];
  const canVerifyNow = r.actions.includes("T6") || r.actions.includes("T7");
  const nextQueue = canVerifyNow ? await getNextVerificationQueue(withUser, user.id, r.id) : { nextId: null, remaining: 0 };

  const backLink =
    from === "verifikasi"
      ? { href: "/verifikasi", label: "Antrean verifikasi" }
      : from === "dashboard"
        ? { href: "/dashboard", label: "Dashboard cabang" }
        : { href: "/referral", label: "Referral saya" };

  return (
    <section>
      <PageHeader
        back={backLink}
        title={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="min-w-0">
              {r.productName}
              {r.customerNickname ? ` · ${r.customerNickname}` : ""}
            </span>
            <StatusBadge status={r.status} />
          </span>
        }
        description={`Lead ${formatDate(r.leadDate)} · dicatat oleh ${r.createdByName}`}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          {(r.possibleDuplicate || (r.status === "BATAL" && r.cancelReason)) && (
            <div className="space-y-3">
              {r.possibleDuplicate && (
                <Alert tone="warning" title="Kemungkinan duplikat">
                  CIF cocok dengan referral lain.
                </Alert>
              )}
              {r.status === "BATAL" && r.cancelReason && (
                <Alert tone="info" title="Referral dibatalkan">
                  Alasan: {r.cancelReason}
                </Alert>
              )}
            </div>
          )}

          <Card>
            <CardHeader title="Data referral" />
            <CardBody>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
                <Field label="Tanggal lead" value={formatDate(r.leadDate)} />
                <Field label="Produk" value={r.productName} />
                <Field label="No. HP nasabah" value={r.customerPhone} />
                <Field label="CIF" value={r.cif} />
                <Field label="No. rekening" value={r.accountNumber} />
                <Field label="No. aplikasi" value={r.applicationNumber} />
                <Field label="Perujuk" value={r.referrer.name} />
                <Field label="Pemroses" value={r.processor.name} />
                <Field label="Verifikator" value={r.verifier?.name} />
                <Field label="Dicatat oleh" value={r.createdByName} />
                <div className="sm:col-span-2">
                  <Field label="Catatan" value={r.notes} />
                </div>
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Riwayat status" />
            <CardBody>
              <ol className="relative space-y-5 text-sm before:absolute before:top-1.5 before:bottom-1.5 before:left-[5px] before:w-px before:bg-line">
                {r.timeline.map((log) => (
                  <li key={log.id} className="relative pl-6">
                    <span
                      aria-hidden="true"
                      className={`absolute top-1.5 left-0 size-[11px] rounded-full ring-2 ring-white ${STATUS_DOT[log.toStatus]}`}
                    />
                    <p className="font-medium text-ink">
                      {log.fromStatus ? `${STATUS_LABEL[log.fromStatus]} → ` : ""}
                      {STATUS_LABEL[log.toStatus]}
                    </p>
                    <p className="text-xs text-muted">
                      {log.changedByName} · {formatDateTime(log.createdAt)}
                    </p>
                    {log.reason && <p className="mt-1 text-ink">Alasan: {log.reason}</p>}
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>

          {r.verifications.length > 0 && (
            <Card>
              <CardHeader title="Verifikasi" />
              <ul className="divide-y divide-line text-sm">
                {r.verifications.map((v) => (
                  <li key={v.id} className="px-4 py-3">
                    <span
                      className={`font-medium ${v.result === "DISETUJUI" ? "text-success-700" : "text-orange-800"}`}
                    >
                      {v.result === "DISETUJUI" ? "Disetujui" : "Diminta revisi"}
                    </span>{" "}
                    <span className="text-muted">
                      oleh {v.verifierName} · {formatDateTime(v.createdAt)}
                    </span>
                    {v.reason && <p className="mt-1 text-ink">Alasan: {v.reason}</p>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <aside className="min-w-0 space-y-6 lg:sticky lg:top-20 lg:self-start">
          <ReferralActions
            referralId={r.id}
            actions={r.actions}
            processors={processors}
            currentProcessorId={r.processor.id}
            knownCif={r.cif}
            knownAccountNumber={r.accountNumber}
            knownApplicationNumber={r.applicationNumber}
            autoOpenBook={autoOpenBook}
            nextQueueId={nextQueue.nextId}
            remainingQueue={nextQueue.remaining}
          />
          {verifierCandidates.length > 0 && <ReassignVerifier referralId={r.id} candidates={verifierCandidates} />}

          <Card>
            <CardHeader title="Bukti" description="Foto atau PDF pendukung referral." />
            <CardBody>
              {uploadFailed && (
                <div className="mb-3">
                  <Alert tone="warning" role="alert">
                    Lead tersimpan, tetapi sebagian lampiran gagal diunggah. Unggah ulang di bawah.
                  </Alert>
                </div>
              )}
              {panel && (
                <Attachments
                  referralId={r.id}
                  canEdit={panel.canEdit}
                  maxFiles={panel.limits.maxFiles}
                  maxMb={Math.floor(panel.limits.maxBytes / (1024 * 1024))}
                  items={panel.items.map((a) => ({
                    id: a.id,
                    originalName: a.originalName,
                    mimeType: a.mimeType,
                    sizeLabel: formatSize(a.sizeBytes),
                    meta: `${a.uploadedByName} · ${formatDateTime(a.createdAt)}`,
                  }))}
                />
              )}
            </CardBody>
          </Card>
        </aside>
      </div>
    </section>
  );
}
