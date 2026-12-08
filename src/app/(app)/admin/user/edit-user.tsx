"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2 } from "lucide-react";
import { resetPasswordAction, updateUserAction } from "@/server/actions/admin";
import { inputClass, primaryButton, secondaryButton } from "@/components/referral/ui";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { focusField, isFieldError, toFormError, type FormError } from "@/components/ui/field-error";
import { useToast } from "@/components/ui/toast";

export interface EditableUser {
  id: string;
  name: string;
  positionCode: string;
  employmentStatus: "ORGANIK" | "NON_ORGANIK";
  active: boolean;
}

const EDIT_FIELDS = ["name", "positionCode", "employmentStatus"] as const;

/** Edit name, position, employment status and active flag. */
export function EditUserForm({
  user,
  positions,
  isSelf,
  onDone,
}: {
  user: EditableUser;
  positions: Array<{ code: string; name: string }>;
  /** The logged-in BBC: own position and active flag are locked (the server enforces this too). */
  isSelf: boolean;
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
    setPending(true);
    setError(null);
    const res = await updateUserAction({
      userId: user.id,
      name: String(f.get("name") ?? ""),
      positionCode: String(f.get("positionCode") ?? ""),
      employmentStatus: String(f.get("employmentStatus") ?? ""),
      active: f.get("active") === "on",
    });
    setPending(false);
    if (!res.ok) {
      const err = toFormError(res);
      setError(err);
      return focusField(formRef.current, err);
    }
    toast.success(`Data ${user.name} disimpan`);
    onDone();
    router.refresh();
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field label="Nama" name="name" error={error}>
        {(a) => <input {...a} name="name" required maxLength={100} defaultValue={user.name} className={inputClass} />}
      </Field>
      <Field
        label="Jabatan"
        name="positionCode"
        error={error}
        hint={isSelf ? "Jabatan akun sendiri tidak bisa diubah." : "Peran aplikasi mengikuti jabatan."}
      >
        {(a) => (
          <>
            <select {...a} name="positionCode" defaultValue={user.positionCode} disabled={isSelf} className={inputClass}>
              {positions.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
            {/* Disabled selects are not submitted; send the current value instead. */}
            {isSelf && <input type="hidden" name="positionCode" value={user.positionCode} />}
          </>
        )}
      </Field>
      <Field label="Status kepegawaian" name="employmentStatus" error={error}>
        {(a) => (
          <select {...a} name="employmentStatus" defaultValue={user.employmentStatus} className={inputClass}>
            <option value="ORGANIK">Organik</option>
            <option value="NON_ORGANIK">Non-organik</option>
          </select>
        )}
      </Field>
      <label className="flex min-h-11 items-center gap-3 rounded-md border border-line px-3 text-sm">
        <input type="checkbox" name="active" defaultChecked={user.active} disabled={isSelf} className="size-4" />
        <span>
          Akun aktif
          <span className="block text-xs text-muted">Akun nonaktif tidak bisa login.</span>
        </span>
        {isSelf && <input type="hidden" name="active" value="on" />}
      </label>
      {error && !isFieldError(error, EDIT_FIELDS) && (
        <Alert tone="danger" role="alert">
          {error.message}
        </Alert>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
          {pending ? "Menyimpan…" : "Simpan"}
        </button>
        <button type="button" disabled={pending} className={secondaryButton} onClick={onDone}>
          Batal
        </button>
      </div>
    </form>
  );
}

/** Set a new password. Two steps: enter it, then confirm (all sessions of that user end). */
export function ResetPasswordForm({ user, onDone }: { user: { id: string; name: string }; onDone: () => void }) {
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<FormError | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    if (password.length < 8) {
      const err = { field: "password", message: "Password minimal 8 karakter" };
      setError(err);
      setConfirming(false);
      return focusField(formRef.current, err);
    }
    setError(null);
    if (!confirming) return setConfirming(true);
    setPending(true);
    const res = await resetPasswordAction({ userId: user.id, password });
    setPending(false);
    if (!res.ok) {
      setConfirming(false);
      const err = toFormError(res);
      setError(err);
      return focusField(formRef.current, err);
    }
    toast.success(`Password ${user.name} diperbarui`);
    onDone();
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field label="Password baru" name="password" error={error} hint="Minimal 8 karakter. Berikan langsung ke yang bersangkutan.">
        {(a) => (
          <input
            {...a}
            name="password"
            type="password"
            required
            minLength={8}
            maxLength={128}
            autoComplete="new-password"
            onChange={() => setConfirming(false)}
            className={inputClass}
          />
        )}
      </Field>
      {confirming && (
        <Alert tone="warning" role="alert" title={`Atur ulang password ${user.name}?`}>
          Semua sesi login-nya akan berakhir. Tekan &ldquo;Ya, atur ulang&rdquo; untuk melanjutkan.
        </Alert>
      )}
      {error && !isFieldError(error, ["password"]) && (
        <Alert tone="danger" role="alert">
          {error.message}
        </Alert>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? (
            <Loader2 aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <KeyRound aria-hidden="true" className="size-4" />
          )}
          {pending ? "Menyimpan…" : confirming ? "Ya, atur ulang" : "Atur ulang password"}
        </button>
        <button type="button" disabled={pending} className={secondaryButton} onClick={onDone}>
          Batal
        </button>
      </div>
    </form>
  );
}
