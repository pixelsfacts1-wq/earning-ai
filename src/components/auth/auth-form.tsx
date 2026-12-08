import { cn } from "@/components/ui/cn";

/** The 400px column inside the form panel (Figma "Form", gap space/24). */
export function AuthForm({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div className={cn("flex w-full max-w-auth-form flex-col items-start gap-6", className)} {...props}>
      {children}
    </div>
  );
}

/** Figma "Heading": H1 title + Body/Default subtitle, gap space/8. */
export function AuthHeading({ title, subtitle }: { title: string; subtitle?: React.ReactNode }) {
  return (
    <div className="flex w-full flex-col gap-2 break-words">
      <h1 className="w-full text-h1 text-primary">{title}</h1>
      {subtitle ? <p className="w-full text-body text-secondary">{subtitle}</p> : null}
    </div>
  );
}

/** Figma "Switch": "No account yet? Request access" row. */
export function AuthSwitch({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-start gap-1 text-body text-secondary">{children}</div>;
}
