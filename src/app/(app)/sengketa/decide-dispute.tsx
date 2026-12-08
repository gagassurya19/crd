"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { DisputeDecision } from "@/domain/referral";
import { decideDisputeAction } from "@/server/actions/referral";
import { inputClass, labelClass, primaryButton, secondaryButton } from "@/components/referral/ui";
import { FieldError, fieldA11y, focusField, isFieldError, toFormError, type FormError } from "@/components/ui/field-error";
import { useToast } from "@/components/ui/toast";

interface Props {
  disputeId: string;
  referrerName: string;
  claimantName: string;
  /** False when the referral is Terverifikasi or Batal: the server refuses a move. */
  canMove: boolean;
}

/** Decision form for one open dispute. The server re-checks role and state. */
export function DecideDispute({ disputeId, referrerName, claimantName, canMove }: Props) {
  const router = useRouter();
  const toast = useToast();
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setErrorState] = useState<FormError | null>(null);
  const setError = (e: FormError | null) => {
    setErrorState(e);
    focusField(formRef.current, e);
  };

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const decision = String(form.get("decision") ?? "") as DisputeDecision;
    const note = String(form.get("note") ?? "").trim();
    if (!decision) return setError({ field: "decision", message: "Pilih keputusan" });
    if (!note) return setError({ field: "note", message: "Catatan keputusan wajib diisi" });
    setPending(true);
    setError(null);
    const res = await decideDisputeAction({ disputeId, decision, note });
    setPending(false);
    if (!res.ok) return setError(toFormError(res));
    setOpen(false);
    toast.success(
      decision === "DIPINDAH_KE_PENGAJU" ? `Sengketa diputuskan: dipindah ke ${claimantName}` : "Sengketa diputuskan: tetap ke perujuk pertama",
    );
    router.refresh();
  }

  if (!open) {
    return (
      <button type="button" className={`mt-3 ${secondaryButton}`} onClick={() => setOpen(true)}>
        Putuskan
      </button>
    );
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="mt-3 space-y-3 rounded-md border border-line bg-canvas p-4" noValidate>
      <fieldset
        className="space-y-2 text-sm"
        aria-invalid={error?.field === "decision" ? true : undefined}
        aria-describedby={error?.field === "decision" ? `${uid}-decision-error` : undefined}
      >
        <legend className={labelClass}>Keputusan</legend>
        <label className="flex items-start gap-2">
          <input type="radio" name="decision" value="TETAP_PERUJUK_PERTAMA" className="mt-1" />
          <span>Tetap ke perujuk pertama ({referrerName})</span>
        </label>
        <label className={`flex items-start gap-2 ${canMove ? "" : "text-subtle"}`}>
          <input type="radio" name="decision" value="DIPINDAH_KE_PENGAJU" className="mt-1" disabled={!canMove} />
          <span>
            Pindahkan ke pengaju ({claimantName})
            {!canMove && <span className="block text-xs">Tidak bisa: referral sudah Terverifikasi atau Batal.</span>}
          </span>
        </label>
        <FieldError id={`${uid}-decision`} name="decision" error={error} />
      </fieldset>
      <div>
        <label htmlFor={`${uid}-note`} className={labelClass}>
          Catatan keputusan
        </label>
        <textarea {...fieldA11y(`${uid}-note`, "note", error)} name="note" rows={2} maxLength={500} className={inputClass} />
        <FieldError id={`${uid}-note`} name="note" error={error} />
      </div>
      {error && !isFieldError(error, ["decision", "note"]) && (
        <p role="alert" className="text-sm text-danger-700">
          {error.message}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Menyimpan…" : "Simpan keputusan"}
        </button>
        <button type="button" disabled={pending} className={secondaryButton} onClick={() => setOpen(false)}>
          Batal
        </button>
      </div>
    </form>
  );
}
