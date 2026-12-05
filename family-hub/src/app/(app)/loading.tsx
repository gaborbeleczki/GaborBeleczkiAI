/** Shown instantly while a page's data loads, so navigation never feels stuck. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Betöltés…" className="space-y-4">
      <div className="skeleton h-52 w-full sm:h-60" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-24" style={{ animationDelay: `${i * 120}ms` }} />
        ))}
      </div>
      <div className="skeleton h-40 w-full" style={{ animationDelay: "200ms" }} />
      <div className="skeleton h-28 w-full" style={{ animationDelay: "320ms" }} />
    </div>
  );
}
