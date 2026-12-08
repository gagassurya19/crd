"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createUserAction } from "@/server/actions/admin";
import { inputClass, primaryButton, secondaryButton } from "@/components/referral/ui";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { focusField, isFieldError, toFormError, type FormError } from "@/components/ui/field-error";
import { useToast } from "@/components/ui/toast";

const FIELDS = ["name", "staffCode", "email", "password", "positionCode", "employmentStatus"] as const;

/** New staff account with an initial password. The server re-validates everything. */
export function CreateUserForm({
  positions,
  onDone,
}: {
  positions: Array<{ code: string; name: string }>;
  onDone: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FormError | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const input = {
      staffCode: String(f.get("staffCode") ?? ""),
      name: String(f.get("name") ?? ""),
      email: String(f.get("email") ?? ""),
      positionCode: String(f.get("positionCode") ?? ""),
      employmentStatus: String(f.get("employmentStatus") ?? ""),
      password: String(f.get("password") ?? ""),
    };
    setPending(true);
    setError(null);
    const res = await createUserAction(input);
    setPending(false);
    if (!res.ok) {
      const err = toFormError(res);
      setError(err);
      return focusField(formRef.current, err);
    }
    toast.success(`Akun ${input.email.trim().toLowerCase()} dibuat. Berikan password awal secara langsung.`);
    onDone();
    router.refresh();
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field label="Nama" name="name" error={error}>
        {(a) => <input {...a} name="name" required maxLength={100} className={inputClass} />}
      </Field>
      <Field label="Kode personel" name="staffCode" error={error}>
        {(a) => <input {...a} name="staffCode" required maxLength={50} className={`${inputClass} font-mono`} />}
      </Field>
      <Field label="Email" name="email" error={error}>
        {(a) => <input {...a} name="email" type="email" required maxLength={200} autoComplete="off" className={inputClass} />}
      </Field>
      <Field label="Password awal" name="password" error={error} hint="Minimal 8 karakter.">
        {(a) => (
          <input
            {...a}
            name="password"
            type="password"
            required
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
            className={inputClass}
          />
        )}
      </Field>
      <Field label="Jabatan" name="positionCode" error={error} hint="Peran aplikasi mengikuti jabatan.">
        {(a) => (
          <select {...a} name="positionCode" required defaultValue="" className={inputClass}>
            <option value="" disabled>
              Pilih jabatan
            </option>
            {positions.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Status kepegawaian" name="employmentStatus" error={error}>
        {(a) => (
          <select {...a} name="employmentStatus" defaultValue="ORGANIK" className={inputClass}>
            <option value="ORGANIK">Organik</option>
            <option value="NON_ORGANIK">Non-organik</option>
          </select>
        )}
      </Field>
      {error && !isFieldError(error, FIELDS) && (
        <Alert tone="danger" role="alert">
          {error.message}
        </Alert>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
          {pending ? "Menyimpan…" : "Tambah personel"}
        </button>
        <button type="button" disabled={pending} className={secondaryButton} onClick={onDone}>
          Batal
        </button>
      </div>
    </form>
  );
}
