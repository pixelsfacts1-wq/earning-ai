import { BracketLabel } from "@/components/ui/bracket-label";
import { Icon } from "@/components/ui/icon";
import { Logo } from "@/components/ui/logo";
import { cn } from "@/components/ui/cn";
import { MODULES } from "@/lib/modules";

/** Figma "EA/AuthAside" (19:1753): dark side panel for the auth screens. */
export function AuthAside({ className }: { className?: string }) {
  return (
    <aside
      className={cn(
        "flex flex-col items-start justify-between gap-10 overflow-hidden rounded-xl bg-ink p-10",
        className,
      )}
    >
      <Logo tone="ink" />
      <div className="flex w-full flex-col items-start gap-6">
        <BracketLabel>Seven tools, one login</BracketLabel>
        <p className="w-full text-display text-on-ink">The work that earns, in one workspace.</p>
        <ul className="flex flex-col items-start gap-3.5">
          {MODULES.map((m) => (
            <li key={m.slug} className="flex items-center gap-3">
              <Icon name={m.icon} />
              <span className="whitespace-nowrap text-label text-on-ink">{m.name}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-body-sm text-on-ink-muted">
        Every access request is reviewed by a person on our team.
      </p>
    </aside>
  );
}
