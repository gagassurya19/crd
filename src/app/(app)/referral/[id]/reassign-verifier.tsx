"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { PersonOption } from "@/server/referrals/queries";
import { reassignVerifierAction } from "@/server/actions/referral";
import { inputClass, labelClass, primaryButton, secondaryButton } from "@/components/referral/ui";
import { FieldError, fieldA11y, focusField, isFieldError, toFormError, type FormError } from "@/components/ui/field-error";
import { useToast } from "@/components/ui/toast";

/** Branch Manager only: move a BOOKED referral to another eligible verifier. */
export function ReassignVerifier({ referralId, candidates }: { referralId: string; candidates: PersonOption[] }) {
  const router = useRouter();
  const toast = useToast();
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
    const verifierId = String(form.get("verifierId") ?? "");
    const reason = String(form.get("reason") ?? "").trim();
    if (!verifierId) return setError({ field: "verifierId", message: "Pilih verifikator baru" });
    if (!reason) return setError({ field: "reason", message: "Alasan wajib diisi" });
    setPending(true);
    setError(null);
    const res = await reassignVerifierAction({ referralId, verifierId, reason });
    setPending(false);
    if (!res.ok) return setError(toFormError(res));
    setOpen(false);
    toast.success("Verifikator dialihkan");
    router.refresh();
  }

  if (!open) {
    return (
      <button type="button" className={`${secondaryButton} w-full`} onClick={() => setOpen(true)}>
        Alihkan verifikator
      </button>
    );
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-3 rounded-lg border border-line bg-white p-4 shadow-card" noValidate>
      <h2 className="text-sm font-semibold text-ink">Alihkan verifikator</h2>
      <div>
        <label htmlFor="verifierId" className={labelClass}>
          Verifikator baru
        </label>
        <select {...fieldA11y("verifierId", "verifierId", error)} name="verifierId" defaultValue="" className={inputClass}>
          <option value="" disabled>
            Pilih verifikator
          </option>
          {candidates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} · {c.positionName}
            </option>
          ))}
        </select>
        <FieldError id="verifierId" name="verifierId" error={error} />
      </div>
      <div>
        <label htmlFor="reassign-reason" className={labelClass}>
          Alasan
        </label>
        <textarea {...fieldA11y("reassign-reason", "reason", error)} name="reason" rows={2} maxLength={500} className={inputClass} />
        <FieldError id="reassign-reason" name="reason" error={error} />
      </div>
      {error && !isFieldError(error, ["verifierId", "reason"]) && (
        <p role="alert" className="text-sm text-danger-700">
          {error.message}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={`${primaryButton} flex-1`}>
          {pending ? "Menyimpan…" : "Alihkan"}
        </button>
        <button type="button" disabled={pending} className={`${secondaryButton} flex-1`} onClick={() => setOpen(false)}>
          Batal
        </button>
      </div>
    </form>
  );
}
