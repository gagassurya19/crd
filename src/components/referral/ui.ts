/** Shared Tailwind classes for form controls. text-base avoids iOS zoom on focus. */
export const inputClass =
  "mt-1 block w-full min-w-0 rounded-md border border-line-strong bg-white px-3 py-2 text-base text-ink placeholder:text-subtle transition-colors hover:border-brand-600 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/25 disabled:cursor-not-allowed disabled:bg-canvas disabled:text-muted aria-[invalid=true]:border-danger-700 aria-[invalid=true]:focus:ring-danger-700/25";
export const labelClass = "block text-sm font-medium text-ink";
const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-md px-4 py-2.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";
export const primaryButton = `${buttonBase} bg-brand-800 text-white hover:bg-brand-900 active:bg-brand-950`;
export const secondaryButton = `${buttonBase} border border-line-strong bg-white text-brand-800 hover:border-brand-700 hover:bg-brand-50`;
export const dangerButton = `${buttonBase} bg-danger-700 text-white hover:bg-danger-800`;
/** Compact variant for row-level actions (no px/py override needed: Tailwind has no class merging here). */
export const secondaryButtonSm =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-line-strong bg-white px-3 py-1.5 text-sm font-medium text-brand-800 transition-colors hover:border-brand-700 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 disabled:cursor-not-allowed disabled:opacity-60";
/** Text-style link used for "kembali", "lihat semua" and inline actions. */
export const linkClass =
  "font-medium text-brand-700 underline-offset-4 hover:text-brand-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded-sm";
export const cardClass = "rounded-lg border border-line bg-white shadow-card";
