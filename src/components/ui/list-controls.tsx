import Link from "next/link";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

type Params = Readonly<Record<string, string | number | undefined>>;

/** URL for `path` with `params`, minus empty values. */
export function hrefWith(path: string, params: Params): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "" && !(k === "page" && Number(v) <= 1)) qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}

/**
 * Chips for the filters in effect; each one links to the same list without it.
 * `keep` holds params that are not filters (e.g. the tab) and are never removed.
 */
export function ActiveFilters({
  path,
  params,
  chips,
  keep = {},
}: {
  path: string;
  params: Params;
  chips: ReadonlyArray<{ key: string; label: string }>;
  keep?: Params;
}) {
  if (chips.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
      <span className="text-xs text-muted">Filter aktif:</span>
      {chips.map((c) => {
        const rest = { ...params, [c.key]: undefined, page: undefined };
        return (
          <Link
            key={c.key}
            href={hrefWith(path, rest)}
            className="inline-flex items-center gap-1 rounded-full border border-brand-100 bg-brand-50 py-1 pr-2 pl-3 text-xs font-medium text-brand-800 transition-colors hover:border-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            {c.label}
            <X aria-hidden="true" className="size-3.5" />
            <span className="sr-only">(hapus filter)</span>
          </Link>
        );
      })}
      {chips.length > 1 && (
        <Link href={hrefWith(path, keep)} className="text-xs font-medium text-brand-700 hover:underline">
          Reset semua
        </Link>
      )}
    </div>
  );
}

/** Previous / next page links. Hidden when everything fits on one page. */
export function Pager({
  path,
  params,
  page,
  hasMore,
  prevLabel = "Sebelumnya",
  nextLabel = "Berikutnya",
}: {
  path: string;
  params: Params;
  page: number;
  hasMore: boolean;
  prevLabel?: string;
  nextLabel?: string;
}) {
  if (page <= 1 && !hasMore) return null;
  const btn =
    "inline-flex items-center gap-1 rounded-md border border-line-strong bg-white px-3 py-2 text-sm font-medium text-brand-800 transition-colors hover:border-brand-700 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-700";
  const off = "inline-flex items-center gap-1 rounded-md border border-line px-3 py-2 text-sm text-subtle";
  return (
    <nav aria-label="Halaman" className="mt-4 flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link href={hrefWith(path, { ...params, page: page - 1 })} className={btn} rel="prev">
          <ChevronLeft aria-hidden="true" className="size-4" />
          {prevLabel}
        </Link>
      ) : (
        <span className={off} aria-disabled="true">
          <ChevronLeft aria-hidden="true" className="size-4" />
          {prevLabel}
        </span>
      )}
      <span className="text-xs text-muted tabular-nums">Halaman {page}</span>
      {hasMore ? (
        <Link href={hrefWith(path, { ...params, page: page + 1 })} className={btn} rel="next">
          {nextLabel}
          <ChevronRight aria-hidden="true" className="size-4" />
        </Link>
      ) : (
        <span className={off} aria-disabled="true">
          {nextLabel}
          <ChevronRight aria-hidden="true" className="size-4" />
        </span>
      )}
    </nav>
  );
}
