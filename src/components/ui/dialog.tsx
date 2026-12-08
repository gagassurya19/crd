"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

type Side = "center" | "right" | "bottom";

const PANEL: Record<Side, string> = {
  center: "m-auto w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem)] rounded-xl",
  right: "my-0 mr-0 ml-auto h-dvh max-h-dvh w-full max-w-md sm:border-l sm:border-line",
  bottom: "mx-0 mt-auto mb-0 max-h-[85dvh] w-full max-w-full rounded-t-xl",
};

/**
 * Panel height limit per side. Set explicitly: inheriting the <dialog>'s UA
 * max-height (a percentage of a fit-content box) collapses the panel to 0 in Safari.
 */
const PANEL_MAX_H: Record<Side, string> = {
  center: "max-h-[calc(100dvh-2rem)]",
  right: "h-full max-h-dvh",
  bottom: "max-h-[85dvh]",
};

const WIDTH = { md: "max-w-md", lg: "max-w-2xl", xl: "max-w-4xl" } as const;

/**
 * Modal built on the native <dialog> element: showModal() makes the rest of the
 * page inert (focus stays inside) and Escape closes it. Focus returns to the
 * element that was focused when the dialog opened. Children mount only while
 * open, so forms inside start fresh every time.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  side = "center",
  size = "md",
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  side?: Side;
  size?: keyof typeof WIDTH;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      d.showModal();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  useEffect(() => {
    const d = ref.current;
    return () => {
      if (d?.open) d.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClose={() => {
        onCloseRef.current();
        returnTo.current?.focus();
        returnTo.current = null;
      }}
      onClick={(e) => {
        // A click on the <dialog> itself (not its panel) is a click on the backdrop.
        if (e.target === e.currentTarget) ref.current?.close();
      }}
      className={`fixed inset-0 overflow-hidden bg-transparent p-0 text-ink backdrop:bg-ink/50 ${PANEL[side]} ${
        side === "center" ? WIDTH[size] : ""
      }`}
    >
      {open && (
        <div
          className={`flex flex-col bg-white shadow-overlay ${PANEL_MAX_H[side]} ${
            side === "center" ? "rounded-xl" : side === "bottom" ? "rounded-t-xl pb-[env(safe-area-inset-bottom)]" : ""
          }`}
        >
          {side === "bottom" && (
            // Grab handle: signals a sheet that slides away (close via ×, Esc or backdrop).
            <div aria-hidden="true" className="flex justify-center pt-2.5">
              <span className="h-1 w-10 rounded-full bg-line-strong" />
            </div>
          )}
          <div
            className={`flex items-start justify-between gap-4 border-b border-line px-5 ${
              side === "bottom" ? "items-center pt-1.5 pb-2" : "py-4"
            }`}
          >
            <div className="min-w-0">
              <h2
                id={titleId}
                className={
                  side === "bottom"
                    ? "text-xs font-semibold tracking-wider text-muted uppercase"
                    : "text-base font-semibold text-ink"
                }
              >
                {title}
              </h2>
              {description && (
                <p id={descId} className="mt-0.5 text-sm text-muted">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => ref.current?.close()}
              aria-label="Tutup"
              className={`${side === "bottom" ? "-mr-3" : "-mt-2 -mr-2"} flex size-11 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-canvas hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-700`}
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          <div className={`min-h-0 flex-1 overflow-y-auto px-5 ${side === "bottom" ? "pt-2 pb-6" : "py-4"}`}>
            {children}
          </div>
          {footer && <div className="border-t border-line px-5 py-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
