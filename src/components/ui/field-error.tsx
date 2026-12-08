import { CircleAlert } from "lucide-react";

/** Error from a form submit. `field` names the input it belongs to, when known. */
export interface FormError {
  field?: string;
  message: string;
}

/** From a failed ActionResult. */
export function toFormError(res: { message: string; field?: string }): FormError {
  return res.field ? { field: res.field, message: res.message } : { message: res.message };
}

/** aria wiring for an input: marks it invalid and points at its message when the error is about it. */
export function fieldA11y(id: string, name: string, error: FormError | null) {
  const bad = error?.field === name;
  return {
    id,
    "aria-invalid": bad ? (true as const) : undefined,
    "aria-describedby": bad ? `${id}-error` : undefined,
  };
}

/** Message under the input it belongs to. Renders nothing for other fields. */
export function FieldError({ id, name, error }: { id: string; name: string; error: FormError | null }) {
  if (!error || error.field !== name) return null;
  return (
    <p id={`${id}-error`} role="alert" className="mt-1.5 flex items-start gap-1.5 text-sm text-danger-700">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {error.message}
    </p>
  );
}

/** The error is shown next to a field the form renders: no need for a general message too. */
export function isFieldError(error: FormError | null, fields: readonly string[]): boolean {
  return !!error?.field && fields.includes(error.field);
}

/** Move focus to the field the error is about (by its name attribute), if the form renders it. */
export function focusField(form: HTMLFormElement | null, error: FormError | null) {
  if (!form || !error?.field) return;
  const el = form.elements.namedItem(error.field);
  if (el instanceof HTMLElement) el.focus();
  else if (el instanceof RadioNodeList && el[0] instanceof HTMLElement) el[0].focus();
}
