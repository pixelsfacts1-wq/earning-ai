"use client";

import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { Icon, type IconName } from "@/components/ui/icon";

/**
 * Figma "Field" (8:206) as used in the provider panel and Add API dialog: Label/Small label,
 * 40px box (border/strong, radius/sm, 12px x / 10px y padding) with optional 16px leading and
 * trailing icons. Focus = accent border + Focus/Accent ring; error = danger/fg border.
 */
export function FieldBox({
  id,
  label,
  leading,
  trailing,
  invalid,
  children,
  className,
}: {
  id: string;
  label: string;
  leading?: IconName;
  trailing?: IconName;
  invalid?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-1 flex-col gap-1.5", className)}>
      <label htmlFor={id} className="w-fit text-label-sm whitespace-nowrap text-secondary">
        {label}
      </label>
      <div
        className={cn(
          "relative flex w-full items-center gap-2 overflow-hidden rounded-sm border bg-surface px-3 py-2.5 transition-[border-color,box-shadow] duration-150",
          invalid
            ? "border-danger-fg focus-within:shadow-[0_0_0_4px_rgb(214_69_61/0.12)]"
            : "border-line-strong focus-within:border-accent focus-within:shadow-focus-accent",
        )}
      >
        {leading ? <Icon name={leading} size={16} /> : null}
        {children}
        {trailing ? <Icon name={trailing} size={16} className="pointer-events-none" /> : null}
      </div>
    </div>
  );
}

export const inputClasses =
  "h-5 min-w-0 flex-1 bg-transparent text-body text-primary outline-none placeholder:text-tertiary disabled:cursor-not-allowed max-sm:text-[16px]";

export function TextInput(props: ComponentProps<"input">) {
  return <input {...props} className={cn(inputClasses, props.className)} />;
}

/** Figma "Toggle" (69:2171/69:2172): 36×22 pill, 16px knob, accent when on. */
export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-[22px] w-9 shrink-0 cursor-pointer rounded-full outline-none transition-colors duration-150 focus-visible:shadow-focus-ring disabled:cursor-not-allowed disabled:opacity-60",
        checked ? "bg-accent" : "bg-line-strong",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute top-[3px] left-[3px] size-4 rounded-full bg-surface transition-transform duration-150",
          checked && "translate-x-[14px]",
        )}
      />
    </button>
  );
}
