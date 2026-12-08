"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { CircleCheck, Info, OctagonAlert, X } from "lucide-react";

type Tone = "success" | "error" | "info";
interface Toast {
  id: number;
  text: string;
  tone: Tone;
}

const ToastContext = createContext<((text: string, tone: Tone) => void) | null>(null);

const STYLE: Record<Tone, string> = {
  success: "border-l-success-700",
  error: "border-l-danger-700",
  info: "border-l-brand-700",
};
const ICON = { success: CircleCheck, error: OctagonAlert, info: Info } as const;
const ICON_COLOR: Record<Tone, string> = {
  success: "text-success-700",
  error: "text-danger-700",
  info: "text-brand-700",
};

const DURATION_MS = 4000;

/**
 * Short confirmations after an action ("Lead diambil"). The live region is
 * polite and never takes focus. Lives in the app layout, so a toast survives a
 * client-side navigation started right after it.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const next = useRef(1);

  const dismiss = useCallback((id: number) => setItems((all) => all.filter((t) => t.id !== id)), []);
  const show = useCallback(
    (text: string, tone: Tone) => {
      const id = next.current++;
      setItems((all) => [...all.slice(-2), { id, text, tone }]);
      window.setTimeout(() => dismiss(id), DURATION_MS);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 md:inset-x-auto md:right-6 md:bottom-6 md:items-end"
      >
        {items.map((t) => {
          const Icon = ICON[t.tone];
          return (
            <div
              key={t.id}
              role={t.tone === "error" ? "alert" : "status"}
              className={`bx-rise pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border border-l-4 border-line bg-white px-4 py-3 text-sm text-ink shadow-overlay ${STYLE[t.tone]}`}
            >
              <Icon aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${ICON_COLOR[t.tone]}`} />
              <p className="min-w-0 flex-1 font-medium">{t.text}</p>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Tutup notifikasi"
                className="-my-1 -mr-2 flex size-7 items-center justify-center rounded text-muted hover:bg-canvas hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

/** No-op outside ToastProvider (e.g. the login page). */
export function useToast() {
  const show = useContext(ToastContext);
  return useMemo(
    () => ({
      success: (text: string) => show?.(text, "success"),
      error: (text: string) => show?.(text, "error"),
      info: (text: string) => show?.(text, "info"),
    }),
    [show],
  );
}
