"use client";

import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";

/**
 * GET filter form. Selects and dates apply as soon as they change; text fields
 * apply on Enter or the submit button. Empty values are left out of the URL and
 * any change starts again from page 1.
 */
export function FilterForm({ children, className }: { children: ReactNode; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();

  function apply(form: HTMLFormElement) {
    const params = new URLSearchParams();
    for (const [k, v] of new FormData(form)) {
      if (typeof v === "string" && v.trim() !== "" && k !== "page") params.set(k, v.trim());
    }
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  return (
    <form
      method="get"
      role="search"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        apply(e.currentTarget);
      }}
      onChange={(e) => {
        const t = e.target;
        if (t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && t.type === "date")) {
          apply(e.currentTarget);
        }
      }}
    >
      {children}
    </form>
  );
}
