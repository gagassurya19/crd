/** Bank logo, served from public/brand (no external request). Full-colour version: navy text + gold. */
export const BANK_LOGO = { src: "/brand/mandiri.svg", alt: "Bank Mandiri", width: 96, height: 28 } as const;
/** Holding logo, single colour (black), shown next to the bank logo. viewBox 1170.75 × 252.03. */
export const HOLDING_LOGO = { src: "/brand/danantara.svg", alt: "Danantara", width: 93, height: 20 } as const;

/**
 * Bank logo + holding (Danantara) logo + CRD wordmark. The logo file is the full-colour version, so on
 * dark (navy) surfaces it sits on a white plate instead of being recoloured
 * (brand rules usually forbid recolouring a logo).
 */
export function BrandMark({
  tone = "dark",
  showBranch = true,
  compact = false,
}: {
  tone?: "dark" | "light";
  showBranch?: boolean;
  /** Smaller logos for tight spaces (mobile header). */
  compact?: boolean;
}) {
  const onDark = tone === "dark";
  return (
    <div>
      <div className="flex items-center gap-3">
        <span
          className={`inline-flex shrink-0 items-center ${compact ? "gap-2" : "gap-3"} ${
            onDark ? `rounded-md bg-white ${compact ? "px-2 py-1" : "px-2.5 py-1.5"}` : ""
          }`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={BANK_LOGO.src}
            alt={BANK_LOGO.alt}
            width={BANK_LOGO.width}
            height={BANK_LOGO.height}
            className={`${compact ? "h-5" : "h-6"} w-auto`}
          />
          <span aria-hidden="true" className={`${compact ? "h-4" : "h-5"} w-px bg-line-strong`} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={HOLDING_LOGO.src}
            alt={HOLDING_LOGO.alt}
            width={HOLDING_LOGO.width}
            height={HOLDING_LOGO.height}
            className={`${compact ? "h-3.5" : "h-[18px]"} w-auto`}
          />
        </span>
        {/* <span aria-hidden="true" className={`h-6 w-px ${onDark ? "bg-white/25" : "bg-line-strong"}`} /> */}
        {/* <span className={`text-lg font-semibold tracking-wide ${onDark ? "text-white" : "text-brand-900"}`}>CRD</span> */}
      </div>
      {showBranch && (
        <p className={`mt-2 text-[11px] font-medium tracking-wider uppercase ${onDark ? "text-brand-100" : "text-muted"}`}>
          Cikini [TIM] Referral Dashboard
        </p>
      )}
    </div>
  );
}
