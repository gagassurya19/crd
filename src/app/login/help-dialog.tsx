"use client";

import { useId, useState } from "react";
import Image from "next/image";
import { CircleHelp } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { ROLE_TUTORIALS } from "./demo-accounts";

export function HelpButton() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(ROLE_TUTORIALS[0].role);
  const tutorial = ROLE_TUTORIALS.find((t) => t.role === active) ?? ROLE_TUTORIALS[0];
  const baseId = useId();

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-md border border-line-strong bg-white px-3 py-1.5 text-sm font-medium text-brand-800 transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
        aria-haspopup="dialog"
      >
        <CircleHelp aria-hidden="true" className="size-4" />
        Bantuan
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Panduan per peran"
        description="Alur kerja langkah demi langkah. Menu yang tampil setelah masuk mengikuti peran akun Anda."
        size="lg"
      >
        <div
          role="tablist"
          aria-label="Peran"
          className="flex flex-wrap gap-1"
          onKeyDown={(e) => {
            // Arrow keys move between roles (WAI-ARIA tabs pattern).
            if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
            e.preventDefault();
            const i = ROLE_TUTORIALS.findIndex((t) => t.role === active);
            const n = ROLE_TUTORIALS.length;
            const next =
              e.key === "Home" ? 0 : e.key === "End" ? n - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + n) % n;
            setActive(ROLE_TUTORIALS[next]!.role);
            document.getElementById(`${baseId}-tab-${next}`)?.focus();
          }}
        >
          {ROLE_TUTORIALS.map((t, i) => (
            <button
              key={t.role}
              id={`${baseId}-tab-${i}`}
              type="button"
              role="tab"
              aria-selected={t.role === active}
              aria-controls={`${baseId}-panel`}
              tabIndex={t.role === active ? 0 : -1}
              onClick={() => setActive(t.role)}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-1 ${
                t.role === active
                  ? "border-brand-800 bg-brand-800 text-white"
                  : "border-line-strong text-ink hover:border-brand-700 hover:text-brand-800"
              }`}
            >
              {t.title.split(" (")[0]}
            </button>
          ))}
        </div>
        <div
          id={`${baseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${ROLE_TUTORIALS.findIndex((t) => t.role === active)}`}
        >
          <h3 className="mt-5 text-sm font-semibold text-ink">{tutorial.title}</h3>
          <ol className="mt-3 space-y-3 pb-1">
            {tutorial.steps.map((s, i) => (
              <li key={s.title} className="flex gap-3">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-50 font-mono text-xs font-semibold text-brand-800"
                >
                  {i + 1}
                </span>
                <div className="min-w-0 text-sm">
                  <p className="font-medium text-ink">{s.title}</p>
                  <p className="mt-0.5 text-muted">{s.detail}</p>
                  {s.image && (
                    <Image
                      src={s.image}
                      alt={`Tampilan layar: ${s.title}`}
                      width={720}
                      height={480}
                      sizes="(min-width: 672px) 560px, 100vw"
                      className="mt-2 h-auto max-h-72 w-auto max-w-full rounded-md border border-line bg-canvas object-contain object-left-top"
                    />
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </Dialog>
    </>
  );
}
