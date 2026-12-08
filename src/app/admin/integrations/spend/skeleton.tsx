import { PageHeader } from "@/components/app/page-header";

/** Loading state for the Spend pages (same blocks as the page, in surface colour). */
export function SpendSkeleton({ title = "API Integrations" }: { title?: string }) {
  return (
    <div aria-busy="true" aria-label="Loading spend" className="flex flex-1 flex-col gap-4">
      <PageHeader title={title} />
      <div className="h-11 w-[216px] max-w-full rounded-full bg-surface" />
      <div className="grid grid-cols-4 gap-4 max-[1100px]:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-32 rounded-md bg-surface" />
        ))}
      </div>
      <div className="h-[434px] rounded-md bg-surface" />
    </div>
  );
}
