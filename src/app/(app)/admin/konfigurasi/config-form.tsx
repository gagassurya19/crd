"use client";

import { useId, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ALLOWED_MIME_TYPES, type ConfigKey } from "@/domain/admin";
import { updateConfigAction } from "@/server/actions/admin";
import { Loader2 } from "lucide-react";
import { inputClass, primaryButton } from "@/components/referral/ui";
import { useToast } from "@/components/ui/toast";

const MIME_LABEL: Record<(typeof ALLOWED_MIME_TYPES)[number], string> = {
  "image/jpeg": "JPG",
  "image/png": "PNG",
  "application/pdf": "PDF",
};

interface Props {
  configKey: ConfigKey;
  value: unknown;
  /** Visible label of the setting, used as the input's accessible name. */
  label?: string;
  /** Unit shown after the number, e.g. "hari kerja". */
  unit?: string;
}

/** One app_config value. The server validates the key and range. */
export function ConfigForm({ configKey, value, label, unit }: Props) {
  const router = useRouter();
  const toast = useToast();
  const errorId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isMime = configKey === "upload_allowed_mime_types";
  const current = Array.isArray(value) ? value : [];

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const next = isMime ? f.getAll("value").map(String) : String(f.get("value") ?? "");
    setPending(true);
    setError(null);
    const res = await updateConfigAction({ key: configKey, value: next });
    setPending(false);
    if (!res.ok) return setError(res.message);
    toast.success(`${label ?? "Konfigurasi"} disimpan`);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="flex items-center gap-2">
        {isMime ? (
          <fieldset
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className="mt-1 flex h-11 min-w-0 flex-1 items-center gap-5 rounded-md border border-line-strong bg-white px-3 text-sm aria-[invalid=true]:border-danger-700"
          >
            <legend className="sr-only">{label ?? "Tipe file"}</legend>
            {ALLOWED_MIME_TYPES.map((m) => (
              <label key={m} className="flex cursor-pointer items-center gap-1.5 font-medium text-ink">
                <input type="checkbox" name="value" value={m} defaultChecked={current.includes(m)} className="size-4" />
                {MIME_LABEL[m]}
              </label>
            ))}
          </fieldset>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <input
              name="value"
              type="number"
              inputMode="numeric"
              aria-label={label ?? "Nilai"}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              defaultValue={typeof value === "number" || typeof value === "string" ? value : ""}
              className={`${inputClass} font-mono tabular-nums`}
            />
            {unit && <span className="mt-1 shrink-0 text-xs text-muted">{unit}</span>}
          </div>
        )}
        <button type="submit" disabled={pending} className={`${primaryButton} mt-1 shrink-0`}>
          {pending && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
          {pending ? "Menyimpan…" : "Simpan"}
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-sm text-danger-700">
          {error}
        </p>
      )}
    </form>
  );
}
