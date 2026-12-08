"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createLeadAction, fileDisputeAction } from "@/server/actions/referral";
import { uploadAttachmentAction } from "@/server/actions/attachment";
import { FilePicker } from "@/components/referral/file-picker";
import type { LeadFormOptions } from "@/server/referrals/queries";
import type { DuplicateInfo } from "@/server/referrals/service";
import { formatDate } from "@/components/referral/format";
import { inputClass, labelClass, primaryButton, secondaryButton } from "@/components/referral/ui";
import { FieldError, fieldA11y, focusField, isFieldError, toFormError, type FormError } from "@/components/ui/field-error";
import { useToast } from "@/components/ui/toast";

interface Props {
  options: LeadFormOptions;
  currentUserId: string;
}

const MAX_FILES = 3;
const MAX_MB = 5;

type Customer = { productId: string; customerPhone: string; cif: string };

/** Fields that show their own error message. */
const FIELDS = ["productId", "customerNickname", "customerPhone", "cif", "notes", "files"] as const;

function text(form: FormData, name: string): string {
  return String(form.get(name) ?? "").trim();
}

/**
 * Catat lead (T1). Mobile-first: one column, full-width controls, nothing
 * wider than the viewport at 360 px (AC-20). The server re-validates
 * everything; the client checks are only for fast feedback.
 */
export function LeadForm({ options, currentUserId }: Props) {
  const router = useRouter();
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setErrorState] = useState<FormError | null>(null);
  const setError = (e: FormError | null) => {
    setErrorState(e);
    focusField(formRef.current, e);
  };
  const [duplicate, setDuplicate] = useState<(DuplicateInfo & { customer: Customer }) | null>(null);
  const [referrerId, setReferrerId] = useState(currentUserId);
  const [processorId, setProcessorId] = useState("");
  const [files, setFiles] = useState<File[]>([]);

  const onBehalf = referrerId !== currentUserId;
  const lockedToSelf = onBehalf && !options.canPickAnyProcessor;
  const effectiveProcessorId = lockedToSelf ? currentUserId : processorId || null;
  const canFastBook = options.isProcessor && (effectiveProcessorId === null || effectiveProcessorId === currentUserId);

  async function submitLead(event: FormEvent<HTMLFormElement>, bookAfter: boolean) {
    event.preventDefault();
    setError(null);
    setDuplicate(null);
    const form = new FormData(event.currentTarget);
    const customer: Customer = {
      productId: text(form, "productId"),
      customerPhone: text(form, "customerPhone"),
      cif: text(form, "cif"),
    };
    if (!customer.productId) return setError({ field: "productId", message: "Pilih produk" });
    if (!customer.cif && !customer.customerPhone) {
      return setError({ field: "customerPhone", message: "Isi no. HP atau CIF nasabah" });
    }
    if (files.length > MAX_FILES) return setError({ field: "files", message: `Maksimal ${MAX_FILES} lampiran` });
    if (files.some((f) => f.size > MAX_MB * 1024 * 1024)) {
      return setError({ field: "files", message: `Ukuran file maksimal ${MAX_MB} MB` });
    }

    setPending(true);
    const res = await createLeadAction({
      ...customer,
      processorId: effectiveProcessorId,
      referrerId: options.canRecordForOthers && onBehalf ? referrerId : null,
      customerNickname: text(form, "customerNickname"),
      notes: text(form, "notes"),
    });
    if (res.ok) {
      const referralId = res.data.referralId;
      // The lead is saved; evidence goes up one file at a time and the server
      // re-checks each one. A failed file can be retried on the detail page.
      let failed = 0;
      for (const file of files) {
        const upload = new FormData();
        upload.set("referralId", referralId);
        upload.set("file", file);
        try {
          if (!(await uploadAttachmentAction(upload)).ok) failed++;
        } catch {
          failed++;
        }
      }
      const params = new URLSearchParams();
      if (bookAfter) params.set("aksi", "booked");
      if (failed) params.set("lampiran", "gagal");
      const qs = params.toString();
      toast.success(failed ? "Lead tersimpan. Sebagian lampiran gagal diunggah" : "Lead tersimpan");
      router.push(`/referral/${referralId}${qs ? `?${qs}` : ""}`);
      return;
    }
    setPending(false);
    if (res.duplicate) {
      setDuplicate({ ...res.duplicate, customer });
      return;
    }
    setError(toFormError(res));
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    return submitLead(event, submitter?.value === "book");
  }

  const autoLabel = options.isProcessor ? "Otomatis (Saya sendiri)" : "Otomatis (BFTM)";

  return (
    <div className="space-y-4">
      <form ref={formRef} onSubmit={onSubmit} className="space-y-4 rounded-lg border border-line bg-white p-4 shadow-card sm:p-5" noValidate>
        <div>
          <label htmlFor="productId" className={labelClass}>
            Produk <span className="text-red-600">*</span>
          </label>
          <select
            {...fieldA11y("productId", "productId", error)}
            name="productId"
            required
            defaultValue=""
            className={inputClass}
          >
            <option value="" disabled>
              Pilih produk
            </option>
            {options.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <FieldError id="productId" name="productId" error={error} />
        </div>

        <div>
          <label htmlFor="customerNickname" className={labelClass}>
            Nama panggilan nasabah
          </label>
          <input
            {...fieldA11y("customerNickname", "customerNickname", error)}
            name="customerNickname"
            maxLength={100}
            autoComplete="off"
            className={inputClass}
          />
          <FieldError id="customerNickname" name="customerNickname" error={error} />
        </div>

        <div>
          <label htmlFor="customerPhone" className={labelClass}>
            No. HP nasabah
          </label>
          <input
            {...fieldA11y("customerPhone", "customerPhone", error)}
            name="customerPhone"
            type="tel"
            inputMode="tel"
            maxLength={30}
            autoComplete="off"
            placeholder="08xx"
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="cif" className={labelClass}>
            CIF
          </label>
          <input
            {...fieldA11y("cif", "cif", error)}
            name="cif"
            inputMode="numeric"
            maxLength={30}
            autoComplete="off"
            className={inputClass}
          />
          {/* "Phone or CIF" is one error, shown under the pair and tied to No. HP. */}
          {isFieldError(error, ["customerPhone", "cif"]) ? (
            <>
              <FieldError id="customerPhone" name="customerPhone" error={error} />
              <FieldError id="cif" name="cif" error={error} />
            </>
          ) : (
            <p className="mt-1 text-xs text-muted">Isi minimal salah satu: no. HP atau CIF.</p>
          )}
        </div>

        {options.canRecordForOthers && (
          <div>
            <label htmlFor="referrerId" className={labelClass}>
              Perujuk
            </label>
            <select
              id="referrerId"
              value={referrerId}
              onChange={(e) => {
                const next = e.target.value;
                setReferrerId(next);
                if (next !== currentUserId && !options.canPickAnyProcessor) {
                  setProcessorId(currentUserId);
                }
              }}
              className={inputClass}
            >
              {options.referrers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.id === currentUserId ? `Saya sendiri (${u.name})` : `${u.name} · ${u.positionName}`}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="processorId" className={labelClass}>
            Pemroses tujuan
          </label>
          <select
            id="processorId"
            value={lockedToSelf ? currentUserId : processorId}
            disabled={lockedToSelf}
            onChange={(e) => setProcessorId(e.target.value)}
            className={inputClass}
          >
            {!lockedToSelf && <option value="">{autoLabel}</option>}
            {options.processors.map((u) => (
              <option key={u.id} value={u.id}>
                {u.id === currentUserId ? `Saya sendiri (${u.name})` : `${u.name} · ${u.positionName}`}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted">
            {lockedToSelf
              ? "Lead atas nama perujuk lain otomatis Anda proses sendiri."
              : "Opsional. Pilih langsung pemroses jika sudah diketahui, atau biarkan otomatis."}
          </p>
        </div>

        <div>
          <label htmlFor="notes" className={labelClass}>
            Catatan
          </label>
          <textarea {...fieldA11y("notes", "notes", error)} name="notes" rows={2} maxLength={1000} className={inputClass} />
          <FieldError id="notes" name="notes" error={error} />
        </div>

        <div>
          <label htmlFor="files" className={labelClass}>
            Lampiran bukti
          </label>
          <FilePicker id="files" files={files} onChange={setFiles} maxFiles={MAX_FILES} disabled={pending} />
          <p className="mt-1 text-xs text-muted">
            Opsional. JPG, PNG, atau PDF; maksimal {MAX_MB} MB per file, {MAX_FILES} file.
          </p>
          <FieldError id="files" name="files" error={error} />
        </div>

        {error && !isFieldError(error, FIELDS) && (
          <p role="alert" className="rounded-md border border-red-200 bg-danger-50 px-3 py-2 text-sm text-danger-800">
            {error.message}
          </p>
        )}

        <div className="space-y-2 border-t border-line pt-4">
          <button type="submit" name="intent" value="lead" disabled={pending} className={`${primaryButton} w-full`}>
            {pending ? "Menyimpan…" : "Simpan lead"}
          </button>
          {canFastBook && (
            <button type="submit" name="intent" value="book" disabled={pending} className={`${secondaryButton} w-full`}>
              {pending ? "Menyimpan…" : "Simpan & lanjut tandai Booked"}
            </button>
          )}
        </div>
      </form>

      {duplicate && <DuplicateNotice info={duplicate} />}
    </div>
  );
}

function DuplicateNotice({ info }: { info: DuplicateInfo & { customer: Customer } }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function onDispute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = text(new FormData(event.currentTarget), "reason");
    if (!reason) return setMessage({ ok: false, text: "Alasan wajib diisi" });
    setPending(true);
    const res = await fileDisputeAction({ ...info.customer, reason });
    setPending(false);
    setMessage(
      res.ok
        ? { ok: true, text: "Sengketa diajukan. Branch Manager akan memutuskan." }
        : { ok: false, text: res.message },
    );
  }

  return (
    <section role="alert" className="rounded-lg border border-gold-100 border-l-4 border-l-warning-700 bg-warning-50 p-4 text-sm text-warning-800">
      <p className="font-semibold">Nasabah dan produk ini sudah direferralkan</p>
      <p className="mt-1">
        Perujuk pertama: <strong>{info.referrerName}</strong>, tanggal {formatDate(info.leadDate)}.
      </p>
      {message?.ok ? (
        <p className="mt-3 text-success-700">{message.text}</p>
      ) : !open ? (
        <button type="button" onClick={() => setOpen(true)} className={`${secondaryButton} mt-3 w-full`}>
          Ajukan sengketa
        </button>
      ) : (
        <form onSubmit={onDispute} className="mt-3 space-y-2" noValidate>
          <label htmlFor="reason" className={labelClass}>
            Alasan sengketa <span className="text-red-600">*</span>
          </label>
          <textarea id="reason" name="reason" rows={2} maxLength={500} className={inputClass} />
          {message && <p className="text-danger-700">{message.text}</p>}
          <button type="submit" disabled={pending} className={`${primaryButton} w-full`}>
            {pending ? "Mengirim…" : "Kirim sengketa"}
          </button>
        </form>
      )}
    </section>
  );
}
