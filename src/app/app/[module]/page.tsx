import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { ToolLink } from "@/components/app/tool-link";
import { buttonClasses, ButtonLink } from "@/components/ui/button";
import { IconTile } from "@/components/ui/icon-tile";
import { requireApproved } from "@/lib/auth/dal";
import { MODULES, getModule, moduleBadge, toolHref } from "@/lib/modules";

// Tools with their own route under /app (e.g. /app/api-integrations) are not generated here.
const OWN_ROUTES = new Set(["api-integrations"]);

export function generateStaticParams() {
  return MODULES.filter((m) => !OWN_ROUTES.has(m.slug)).map((m) => ({ module: m.slug }));
}

export async function generateMetadata({ params }: PageProps<"/app/[module]">): Promise<Metadata> {
  const { module } = await params;
  return { title: getModule(module)?.name ?? "Tool" };
}

/**
 * /app/<slug>: landing page for a tool that has no URL yet ("Being set up"), or a hand-off
 * page for a live tool. Not in Figma; built from EA/PageHeader (eyebrow "Tools / <name>") and
 * the ToolCard pieces.
 */
export default function ToolPage({ params }: PageProps<"/app/[module]">) {
  return (
    <Suspense fallback={<div aria-busy="true" className="flex-1" />}>
      <ToolPageContent params={params} />
    </Suspense>
  );
}

// Pages render in parallel with their layout: this content is gated by its own requireApproved().
async function ToolPageContent({ params }: { params: PageProps<"/app/[module]">["params"] }) {
  await requireApproved();
  const { module } = await params;
  const tool = getModule(module);
  if (!tool) notFound();

  const target = toolHref(tool);
  const live = target.href !== `/app/${tool.slug}`;
  // Live tools open straight away (switcher, search, hub): no hand-off page in between.
  // toolHref() only returns https URLs or same-site paths, so this is never an open redirect.
  if (live) redirect(target.href);
  const badge = moduleBadge(tool);

  return (
    <>
      <PageHeader
        eyebrow={`Tools / ${tool.name}`}
        title={tool.name}
        subtitle={tool.description}
        actions={
          <ButtonLink href="/app" variant="secondary">
            All tools
          </ButtonLink>
        }
      />
      <section className="flex w-full max-w-readable flex-col items-start gap-3 rounded-lg bg-surface p-5">
        <div className="flex w-full items-center justify-between gap-3">
          <IconTile icon={tool.cardIcon} tone="subtle" size={40} />
          <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
        </div>
        {live ? (
          <>
            <h2 className="text-h2 text-primary">Ready when you are</h2>
            <p className="text-body-sm text-secondary">{tool.name} opens in its own workspace.</p>
            <ToolLink target={target} className={buttonClasses({ variant: "accent" })}>
              Open {tool.name}
            </ToolLink>
          </>
        ) : (
          <>
            <h2 className="text-h2 text-primary">This tool is being set up</h2>
            <p className="text-body-sm text-secondary">
              {tool.name} is not open yet. It will launch from your workspace as soon as it is ready.
            </p>
          </>
        )}
      </section>
    </>
  );
}
