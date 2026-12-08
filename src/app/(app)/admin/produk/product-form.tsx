"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createProductAction, updateProductAction } from "@/server/actions/admin";
import { inputClass, primaryButton, secondaryButton } from "@/components/referral/ui";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { focusField, isFieldError, toFormError, type FormError } from "@/components/ui/field-error";
import { useToast } from "@/components/ui/toast";

export interface EditableProduct {
  id: string;
  name: string;
  category: string;
  retentionMonths: number;
  active: boolean;
}

const FIELDS = ["name", "category", "retentionMonths"] as const;

/** Add (no `product`) or edit a product. */
export function ProductForm({
  product,
  defaultRetentionMonths,
  onDone,
}: {
  product?: EditableProduct;
  defaultRetentionMonths: number;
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
    const fields = {
      name: String(f.get("name") ?? ""),
      category: String(f.get("category") ?? ""),
      retentionMonths: String(f.get("retentionMonths") ?? ""),
    };
    setPending(true);
    setError(null);
    const res = product
      ? await updateProductAction({ productId: product.id, active: f.get("active") === "on", ...fields })
      : await createProductAction(fields);
    setPending(false);
    if (!res.ok) {
      const err = toFormError(res);
      setError(err);
      return focusField(formRef.current, err);
    }
    toast.success(product ? `Produk ${fields.name.trim()} disimpan` : `Produk ${fields.name.trim()} ditambahkan`);
    onDone();
    router.refresh();
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field label="Nama produk" name="name" error={error}>
        {(a) => <input {...a} name="name" required maxLength={100} defaultValue={product?.name} className={inputClass} />}
      </Field>
      <Field label="Kategori" name="category" error={error}>
        {(a) => (
          <input {...a} name="category" required maxLength={100} defaultValue={product?.category} className={inputClass} />
        )}
      </Field>
      <Field label="Masa retensi (bulan)" name="retentionMonths" error={error} hint="0–120 bulan.">
        {(a) => (
          <input
            {...a}
            name="retentionMonths"
            type="number"
            inputMode="numeric"
            min={0}
            max={120}
            required
            defaultValue={product?.retentionMonths ?? defaultRetentionMonths}
            className={`${inputClass} font-mono tabular-nums`}
          />
        )}
      </Field>
      {product && (
        <label className="flex min-h-11 items-center gap-3 rounded-md border border-line px-3 text-sm">
          <input type="checkbox" name="active" defaultChecked={product.active} className="size-4" />
          <span>
            Produk aktif
            <span className="block text-xs text-muted">Produk nonaktif tidak bisa dipilih di lead baru.</span>
          </span>
        </label>
      )}
      {error && !isFieldError(error, FIELDS) && (
        <Alert tone="danger" role="alert">
          {error.message}
        </Alert>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending && <Loader2 aria-hidden="true" className="size-4 animate-spin" />}
          {pending ? "Menyimpan…" : product ? "Simpan" : "Tambah produk"}
        </button>
        <button type="button" disabled={pending} className={secondaryButton} onClick={onDone}>
          Batal
        </button>
      </div>
    </form>
  );
}
