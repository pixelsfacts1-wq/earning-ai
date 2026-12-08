import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { ToolCard } from "@/components/app/tool-card";
import { requireApproved } from "@/lib/auth/dal";
import { toolWarnings } from "@/lib/integrations/tool-health";
import { MODULES } from "@/lib/modules";

export const metadata: Metadata = { title: "All tools" };

/** Figma "App / All tools" (9:484): greeting + the tools grid. */
export default function AppHome() {
  return (
    <Suspense fallback={<HubSkeleton />}>
      <Hub />
    </Suspense>
  );
}

// Pages render in parallel with their layout, so the layout gate alone does not stop a
// page's output from being serialised: everything here sits behind requireApproved().
async function Hub() {
  const user = await requireApproved();
  const firstName = user.profile.full_name.trim().split(/\s+/)[0];
  // An API a tool uses is in error or paused by a spend cap → warning on that card.
  const warnings = await toolWarnings().catch(() => ({}) as Awaited<ReturnType<typeof toolWarnings>>);

  return (
    <>
      <PageHeader
        title={firstName ? `Welcome back, ${firstName}` : "Welcome back"}
        subtitle="Seven tools, one workspace. Open one to get started."
      />
      <section
        aria-label="Tools"
        className="grid flex-1 auto-rows-[minmax(200px,auto)] grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:grid-rows-[repeat(2,minmax(220px,1fr))]"
      >
        {MODULES.map((tool) => (
          <ToolCard
            key={tool.slug}
            tool={tool}
            warning={warnings[tool.slug as keyof typeof warnings]}
            className={tool.featured ? "sm:col-span-2" : undefined}
          />
        ))}
      </section>
    </>
  );
}

function HubSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-1 flex-col gap-4">
      <div className="min-h-20" />
      <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" />
    </div>
  );
}
