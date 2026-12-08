"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { ReferralStatus, TransitionId } from "@/domain/referral";
import type { PersonOption } from "@/server/referrals/queries";
import { takeAndBookReferralAction, transitionReferralAction } from "@/server/actions/referral";
import { CircleCheck, Loader2 } from "lucide-react";
import { dangerButton, inputClass, labelClass, primaryButton, secondaryButton } from "@/components/referral/ui";
import { FieldError, fieldA11y, focusField, isFieldError, toFormError, type FormError } from "@/components/ui/field-error";
import { useToast } from "@/components/ui/toast";

type DialogAction = TransitionId | "T2_T5";

interface ActionDef {
  label: string;
  to: ReferralStatus;
  confirm: string;
  danger?: boolean;
  needsReason?: boolean;
  /** Toast after success. */
  done?: string;
}

const ACTIONS: Record<DialogAction, ActionDef> = {
  T2: { label: "Ambil lead", to: "DIPROSES", confirm: "Ambil lead ini untuk diproses?", done: "Lead diambil. Status: Diproses" },
  T2_T5: {
    label: "Ambil & Tandai Booked",
    to: "BOOKED",
    confirm: "Ambil lead sekaligus tandai Booked. Isi minimal satu: no. rekening, CIF, atau no. aplikasi.",
    done: "Lead diambil dan ditandai Booked. Menunggu verifikasi",
  },
  T3: { label: "Ganti pemroses", to: "LEAD", confirm: "Pilih pemroses baru.", done: "Pemroses diganti" },
  T4: { label: "Batalkan", to: "BATAL", confirm: "Batalkan referral ini? Status Batal tidak bisa dibuka lagi.", danger: true, needsReason: true, done: "Referral dibatalkan" },
  T5: { label: "Tandai Booked", to: "BOOKED", confirm: "Isi minimal satu: no. rekening, CIF, atau no. aplikasi.", done: "Ditandai Booked. Menunggu verifikasi" },
  T6: { label: "Setujui", to: "TERVERIFIKASI", confirm: "Setujui referral ini sebagai Terverifikasi?" },
  T7: { label: "Minta revisi", to: "REVISI", confirm: "Minta pemroses memperbaiki bukti?", needsReason: true },
  T8: { label: "Kirim ulang ke verifikator", to: "BOOKED", confirm: "Periksa data booking dan bukti sebelum mengirim ulang ke antrean verifikasi.", done: "Dikirim ulang ke verifikator" },
  T9: { label: "Batalkan", to: "BATAL", confirm: "Batalkan referral yang sudah Terverifikasi? Reward dalam masa retensi akan di-clawback.", danger: true, needsReason: true, done: "Referral dibatalkan. Reward ditarik sesuai aturan" },
};

interface Props {
  referralId: string;
  actions: TransitionId[];
  /** Only for T3. */
  processors: PersonOption[];
  currentProcessorId: string;
  knownCif: string | null;
  knownAccountNumber: string | null;
  knownApplicationNumber: string | null;
  /** Open the booking dialog immediately (e.g. ?aksi=booked after fast intake). */
  autoOpenBook?: boolean;
  /** Next item waiting in the viewer's verification queue after T6/T7. */
  nextQueueId?: string | null;
  remainingQueue?: number;
}

function text(form: FormData, name: string): string {
  return String(form.get(name) ?? "").trim();
}

const BOOKING_REQUIRED: FormError = {
  field: "accountNumber",
  message: "Isi minimal satu: no. rekening, CIF, atau no. aplikasi",
};
const PRODUCT_CONFIRM: FormError = { field: "productConfirmed", message: "Centang konfirmasi produk final" };
/** Inputs this form can show an error next to. */
const FIELDS = ["newProcessorId", "accountNumber", "cif", "applicationNumber", "productConfirmed", "reason"] as const;

/**
 * Buttons for the transitions the viewer may start. Each opens a
 * confirmation dialog; reasons are required where the spec says so. The
 * server re-checks permission and state on every submit.
 */
export function ReferralActions({
  referralId,
  actions,
  processors,
  currentProcessorId,
  knownCif,
  knownAccountNumber,
  knownApplicationNumber,
  autoOpenBook = false,
  nextQueueId = null,
  remainingQueue = 0,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const initialDialog: DialogAction | null = autoOpenBook
    ? actions.includes("T2")
      ? "T2_T5"
      : actions.includes("T5")
        ? "T5"
        : null
    : null;
  const [active, setActive] = useState<DialogAction | null>(initialDialog);
  const [pending, setPending] = useState(false);
  const [error, setErrorState] = useState<FormError | null>(null);
  const [verifiedDone, setVerifiedDone] = useState<TransitionId | null>(null);

  if (verifiedDone === "T6" || verifiedDone === "T7") {
    return (
      <div role="status" className="space-y-3 rounded-lg border border-green-200 bg-success-50 p-4 text-sm">
        <p className="flex items-center gap-2 font-semibold text-success-700">
          <CircleCheck aria-hidden="true" className="size-4 shrink-0" />
          {verifiedDone === "T6" ? "Referral disetujui (Terverifikasi)." : "Permintaan revisi dikirim ke pemroses."}
        </p>
        <div className="flex flex-wrap gap-2">
          {nextQueueId ? (
            <Link href={`/referral/${nextQueueId}?from=verifikasi`} className={`${primaryButton} flex-1 text-center`}>
              Lanjut antrean berikutnya ({remainingQueue})
            </Link>
          ) : (
            <p className="w-full text-success-700">Tidak ada antrean verifikasi tersisa.</p>
          )}
          <Link href="/verifikasi" className={`${secondaryButton} flex-1 bg-white text-center`}>
            Kembali ke antrean
          </Link>
        </div>
      </div>
    );
  }

  if (actions.length === 0) return null;

  // Put "Ambil & Tandai Booked" right next to "Ambil lead" when T2 is available.
  const buttonActions: DialogAction[] = actions.flatMap((id) => (id === "T2" ? (["T2", "T2_T5"] as const) : [id]));
  const def = active ? ACTIONS[active] : null;
  const showsBookingInputs = active === "T5" || active === "T2_T5" || active === "T8";

  /** Show the error next to its field (or above the buttons) and move focus there. */
  function setError(err: FormError | string | null) {
    const e = typeof err === "string" ? { message: err } : err;
    setErrorState(e);
    if (e) focusField(formRef.current, e);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active || !def) return;
    const form = new FormData(event.currentTarget);

    if (active === "T2_T5") {
      const accountNumber = text(form, "accountNumber");
      const cif = knownCif ?? text(form, "cif");
      const applicationNumber = text(form, "applicationNumber");
      const productConfirmed = form.get("productConfirmed") === "on";
      if (!accountNumber && !cif && !applicationNumber) return setError(BOOKING_REQUIRED);
      if (!productConfirmed) return setError(PRODUCT_CONFIRM);
      setError(null);
      setPending(true);
      const res = await takeAndBookReferralAction({
        referralId,
        accountNumber,
        cif,
        applicationNumber,
        productConfirmed,
      });
      setPending(false);
      if (!res.ok) return setError(toFormError(res));
      setActive(null);
      if (def.done) toast.success(def.done);
      router.refresh();
      return;
    }

    const payload: Record<string, unknown> = { referralId, to: def.to };

    if (def.needsReason) {
      payload.reason = text(form, "reason");
      if (!payload.reason) return setError({ field: "reason", message: "Alasan wajib diisi" });
    }
    if (active === "T3") {
      payload.newProcessorId = text(form, "newProcessorId");
      if (!payload.newProcessorId) return setError({ field: "newProcessorId", message: "Pilih pemroses baru" });
    }
    if (active === "T5") {
      payload.accountNumber = text(form, "accountNumber");
      payload.cif = knownCif ?? text(form, "cif");
      payload.applicationNumber = text(form, "applicationNumber");
      payload.productConfirmed = form.get("productConfirmed") === "on";
      if (!payload.accountNumber && !payload.cif && !payload.applicationNumber) return setError(BOOKING_REQUIRED);
      if (!payload.productConfirmed) return setError(PRODUCT_CONFIRM);
    }
    if (active === "T8") {
      payload.accountNumber = text(form, "accountNumber");
      payload.cif = text(form, "cif");
      payload.applicationNumber = text(form, "applicationNumber");
      if (!payload.accountNumber && !payload.cif && !payload.applicationNumber) return setError(BOOKING_REQUIRED);
    }

    setError(null);
    setPending(true);
    const res = await transitionReferralAction(payload);
    setPending(false);
    if (!res.ok) return setError(toFormError(res));
    const finished = active;
    setActive(null);
    if (finished === "T6" || finished === "T7") setVerifiedDone(finished);
    else if (def.done) toast.success(def.done);
    router.refresh();
  }

  return (
    <div className="rounded-lg border border-line bg-white shadow-card">
      {!active && (
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold text-ink">Tindakan</h2>
          <p className="mt-0.5 text-xs text-muted">Langkah yang dapat Anda lakukan pada status ini.</p>
        </div>
      )}
      {!active && (
        <div className="flex flex-col gap-2 p-4">
          {buttonActions.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setError(null);
                setActive(id);
              }}
              className={
                ACTIONS[id].danger
                  ? `${secondaryButton} w-full border-red-200 text-danger-700 hover:border-danger-700 hover:bg-danger-50`
                  : id === "T2_T5"
                    ? `${secondaryButton} w-full`
                    : `${primaryButton} w-full`
              }
            >
              {ACTIONS[id].label}
            </button>
          ))}
        </div>
      )}

      {active && def && (
        <form
          ref={formRef}
          role="dialog"
          aria-modal="false"
          aria-labelledby="action-title"
          onSubmit={onSubmit}
          noValidate
          className={`space-y-3 rounded-lg p-4 ${def.danger ? "border-t-4 border-t-danger-700" : "border-t-4 border-t-brand-800"}`}
        >
          <h2 id="action-title" className="font-semibold text-ink">
            {def.label}
          </h2>
          <p className="text-sm text-muted">{def.confirm}</p>

          {active === "T3" && (
            <div>
              <label htmlFor="newProcessorId" className={labelClass}>
                Pemroses baru
              </label>
              <select
                {...fieldA11y("newProcessorId", "newProcessorId", error)}
                name="newProcessorId"
                defaultValue=""
                className={inputClass}
              >
                <option value="" disabled>
                  Pilih pemroses
                </option>
                {processors
                  .filter((p) => p.id !== currentProcessorId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.positionName}
                    </option>
                  ))}
              </select>
              <FieldError id="newProcessorId" name="newProcessorId" error={error} />
            </div>
          )}

          {showsBookingInputs && (
            <>
              <div>
                <label htmlFor="accountNumber" className={labelClass}>
                  No. rekening
                </label>
                <input
                  {...fieldA11y("accountNumber", "accountNumber", error)}
                  name="accountNumber"
                  inputMode="numeric"
                  maxLength={30}
                  defaultValue={knownAccountNumber ?? ""}
                  autoFocus={active === "T2_T5" || active === "T5"}
                  className={inputClass}
                />
              </div>
              {(active === "T8" || knownCif === null) && (
                <div>
                  <label htmlFor="cif" className={labelClass}>
                    CIF
                  </label>
                  <input
                    {...fieldA11y("cif", "cif", error)}
                    name="cif"
                    inputMode="numeric"
                    maxLength={30}
                    defaultValue={knownCif ?? ""}
                    className={inputClass}
                  />
                </div>
              )}
              <div>
                <label htmlFor="applicationNumber" className={labelClass}>
                  No. aplikasi
                </label>
                <input
                  {...fieldA11y("applicationNumber", "applicationNumber", error)}
                  name="applicationNumber"
                  maxLength={50}
                  defaultValue={knownApplicationNumber ?? ""}
                  className={inputClass}
                />
              </div>
              {/* "At least one of the three" is one error, shown under the group and tied to No. rekening. */}
              <FieldError id="accountNumber" name="accountNumber" error={error} />
              <FieldError id="cif" name="cif" error={error} />
              <FieldError id="applicationNumber" name="applicationNumber" error={error} />
              {(active === "T5" || active === "T2_T5") && (
                <div>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="productConfirmed"
                      {...fieldA11y("productConfirmed", "productConfirmed", error)}
                      className="size-4 accent-brand-800"
                    />
                    Produk final sudah sesuai
                  </label>
                  <FieldError id="productConfirmed" name="productConfirmed" error={error} />
                </div>
              )}
            </>
          )}

          {def.needsReason && (
            <div>
              <label htmlFor="reason" className={labelClass}>
                Alasan <span className="text-red-600">*</span>
              </label>
              <textarea
                {...fieldA11y("reason", "reason", error)}
                name="reason"
                rows={2}
                maxLength={500}
                className={inputClass}
              />
              <FieldError id="reason" name="reason" error={error} />
            </div>
          )}

          {error && !isFieldError(error, FIELDS) && (
            <p role="alert" className="rounded-md border border-red-200 bg-danger-50 px-3 py-2 text-sm text-danger-800">
              {error.message}
            </p>
          )}

          <div className="flex gap-2">
            <button type="button" onClick={() => setActive(null)} disabled={pending} className={`${secondaryButton} flex-1`}>
              Kembali
            </button>
            <button type="submit" disabled={pending} className={`${def.danger ? dangerButton : primaryButton} flex-1`}>
              {pending && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
              {pending ? "Memproses…" : "Konfirmasi"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
