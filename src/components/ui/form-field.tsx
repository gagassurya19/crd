"use client";

import { useId, type ReactNode } from "react";
import { labelClass } from "@/components/referral/ui";
import { FieldError, fieldA11y, type FormError } from "@/components/ui/field-error";

/**
 * Label + control + its own error message. The control receives the id and
 * aria attributes through the render prop, so any input/select fits.
 */
export function Field({
  label,
  name,
  error,
  hint,
  children,
}: {
  label: ReactNode;
  name: string;
  error: FormError | null;
  hint?: ReactNode;
  children: (a11y: ReturnType<typeof fieldA11y>) => ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      {children(fieldA11y(id, name, error))}
      {hint && error?.field !== name && <p className="mt-1 text-xs text-muted">{hint}</p>}
      <FieldError id={id} name={name} error={error} />
    </div>
  );
}
