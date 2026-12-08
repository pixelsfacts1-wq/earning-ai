import { Logo } from "@/components/ui/logo";
import { AuthAside } from "./auth-aside";

/**
 * Two-panel auth layout (Figma "Auth / *" frames, 1440×900): canvas with a 16px gutter,
 * a white form panel and the dark AuthAside (560px). Below 1024px the aside is hidden and
 * the logo moves above the form.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-stretch gap-4 bg-canvas p-2 sm:p-4">
      <main className="flex min-w-0 flex-1 flex-col items-center overflow-hidden rounded-xl bg-surface px-5 py-8 sm:px-8 lg:justify-center lg:py-12">
        <Logo tone="surface" className="mb-10 self-center lg:hidden" />
        <div className="flex w-full flex-1 flex-col items-center justify-start lg:justify-center">{children}</div>
      </main>
      <AuthAside className="sticky top-4 hidden max-h-[calc(100dvh-32px)] min-h-[calc(100dvh-32px)] shrink-0 lg:flex lg:w-[440px] xl:w-[560px]" />
    </div>
  );
}
