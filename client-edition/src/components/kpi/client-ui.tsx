"use client";

import { useEffect, useId, useRef, useState, useTransition, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { KpiIcon, type KpiIconName } from "./kpi-icon";

/** Modal dialog / right drawer built on <dialog> (focus trap, Esc, backdrop click). */
export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  variant = "dialog",
  width = 560,
  leading,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  variant?: "dialog" | "drawer";
  width?: number;
  leading?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      style={{ maxWidth: `min(${width}px, calc(100vw - 32px))` }}
      className={cn(
        "m-0 w-full overflow-hidden bg-surface p-0 text-primary shadow-overlay backdrop:bg-ink/40",
        variant === "drawer"
          ? "fixed inset-y-4 right-4 left-auto h-[calc(100dvh-32px)] max-h-none rounded-xl"
          : "fixed inset-0 m-auto h-fit max-h-[calc(100dvh-32px)] rounded-xl",
      )}
    >
      {open ? (
        <div className={cn("flex max-h-[inherit] flex-col", variant === "drawer" && "h-full")}>
          <div className="flex items-start gap-3 px-6 pt-6 pb-4">
            {leading}
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <h2 id={titleId} className="text-h3">
                {title}
              </h2>
              {subtitle ? <p className="text-body-sm text-secondary">{subtitle}</p> : null}
            </div>
            <IconBtn icon="x" label="Close" onClick={onClose} />
          </div>
          {variant === "drawer" ? <hr className="border-0 border-t border-line" /> : null}
          <div className={cn("flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6", variant === "drawer" ? "py-6" : "pb-6")}>{children}</div>
          {footer ? (
            <div className={cn("flex flex-wrap items-center gap-2 px-6 py-4", variant === "drawer" ? "border-t border-line bg-subtle" : "pt-0 pb-6")}>{footer}</div>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}

export function IconBtn({ icon, label, onClick, tone = "ghost", size = "sm", className, ...rest }: { icon: KpiIconName; label: string; tone?: "ghost" | "surface"; size?: "sm" | "md" } & Omit<ComponentProps<"button">, "children">) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full text-secondary outline-none transition-colors hover:text-primary focus-visible:shadow-focus-ring",
        size === "sm" ? "size-8" : "size-10",
        tone === "surface" ? "border border-line-strong bg-surface hover:bg-subtle" : "hover:bg-hover",
        className,
      )}
      {...rest}
    >
      <KpiIcon name={icon} size={size === "sm" ? 16 : 20} />
    </button>
  );
}

/** Figma KPI/Toggle (561:21294). */
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full outline-none transition-colors focus-visible:shadow-focus-ring disabled:cursor-not-allowed disabled:opacity-60",
        checked ? "bg-accent" : "bg-line-strong",
      )}
    >
      <span className={cn("absolute size-4 rounded-full bg-white transition-transform", checked ? "translate-x-[18px]" : "translate-x-0.5")} />
    </button>
  );
}

const boxCls =
  "w-full rounded-sm border border-line-strong bg-surface px-3 text-body text-primary outline-none transition-[border-color,box-shadow] placeholder:text-tertiary focus:border-accent focus:shadow-focus-accent max-sm:text-[16px]";

export function Label({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="w-fit text-label-sm text-secondary">
      {children}
    </label>
  );
}

export function Input({ label, className, icon, ...props }: { label: string; icon?: KpiIconName } & ComponentProps<"input">) {
  const id = useId();
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Label htmlFor={props.id ?? id}>{label}</Label>
      <div className="relative">
        {icon ? <KpiIcon name={icon} size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-secondary" /> : null}
        <input id={props.id ?? id} className={cn(boxCls, "h-11", icon && "pl-9")} {...props} />
      </div>
    </div>
  );
}

export function TextArea({ label, className, ...props }: { label: string } & ComponentProps<"textarea">) {
  const id = useId();
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Label htmlFor={props.id ?? id}>{label}</Label>
      <textarea id={props.id ?? id} rows={3} className={cn(boxCls, "min-h-[88px] resize-y py-2.5")} {...props} />
    </div>
  );
}

export function Select({ label, options, className, ...props }: { label: string; options: readonly { value: string; label: string }[] } & ComponentProps<"select">) {
  const id = useId();
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      {label ? <Label htmlFor={props.id ?? id}>{label}</Label> : null}
      <div className="relative">
        <select id={props.id ?? id} aria-label={label || undefined} className={cn(boxCls, "h-11 cursor-pointer appearance-none pr-9")} {...props}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <KpiIcon name="caret-down" size={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-secondary" />
      </div>
    </div>
  );
}

/** Single-choice chips (Figma "How did it go?" / appointment outcome). */
export function Choice<T extends string>({ value, onChange, options, label, tone = "warning" }: { value: T | ""; onChange: (v: T) => void; options: readonly { value: T; label: string; icon?: KpiIconName }[]; label: string; tone?: "warning" | "success" }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-label-sm text-secondary">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(o.value)}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-sm border px-3 text-label-sm outline-none transition-colors focus-visible:shadow-focus-ring",
                on ? (tone === "success" ? "border-success bg-success-subtle" : "border-warning bg-warning-subtle") : "border-line hover:bg-subtle",
              )}
            >
              {o.icon ? <KpiIcon name={o.icon} size={16} /> : null}
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function ErrorText({ children }: { children?: string | null }) {
  return children ? (
    <p role="alert" className="text-body-sm text-danger-fg">
      {children}
    </p>
  ) : null;
}

/** Runs a server action with pending + error state. */
export function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run<R extends { ok: boolean; error?: string }>(fn: () => Promise<R>, onOk?: (r: R) => void) {
    setError(null);
    start(async () => {
      try {
        const r = await fn();
        if (r.ok) onOk?.(r);
        else setError(r.error ?? "Something went wrong. Please try again.");
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  }
  return { pending, error, setError, run };
}

/** <input type="datetime-local"> value (browser time) <-> ISO. */
export function toLocalInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function fromLocalInput(v: string) {
  return v ? new Date(v).toISOString() : "";
}
export function todayInput() {
  return toLocalInput(new Date()).slice(0, 10);
}
