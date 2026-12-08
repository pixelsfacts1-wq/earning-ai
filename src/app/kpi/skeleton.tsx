/** Loading state for KPI pages (streams in behind Suspense). */
export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex animate-pulse flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="h-4 w-40 rounded-2xs bg-hover" />
        <div className="h-8 w-64 rounded-xs bg-hover" />
        <div className="h-4 w-96 max-w-full rounded-2xs bg-hover" />
      </div>
      <div className="grid grid-cols-4 gap-4 max-xl:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[120px] rounded-lg bg-surface" />
        ))}
      </div>
      <div className="h-[420px] rounded-lg bg-surface" />
    </div>
  );
}
