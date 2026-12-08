/**
 * Instant loading state for every logged-in screen.
 *
 * All screens are dynamic (per-user, RLS-scoped queries to Supabase), so
 * without this boundary a navigation waits for every database round trip
 * before anything changes. With it, the layout (sidebar) stays and this
 * skeleton shows immediately; <Link> prefetch also loads it ahead of time.
 */
export default function AppLoading() {
  return (
    <section aria-busy="true" aria-live="polite" className="animate-pulse motion-reduce:animate-none">
      <span className="sr-only">Memuat…</span>
      <div className="h-7 w-56 rounded bg-line" />
      <div className="mt-2 h-4 w-80 max-w-full rounded bg-line/60" />
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-24 rounded-lg border border-line bg-white" />
        ))}
      </div>
      <div className="mt-6 rounded-lg border border-line bg-white">
        <div className="h-11 border-b border-line" />
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-line px-4 py-3 last:border-b-0">
            <div className="h-4 flex-1 rounded bg-line/70" />
            <div className="h-5 w-20 rounded-full bg-line/70" />
          </div>
        ))}
      </div>
    </section>
  );
}
