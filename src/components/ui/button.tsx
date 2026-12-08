import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "./cn";

/**
 * Figma "Button" (6:27). Pill buttons.
 * primary (ink) = the one main action per view · accent (cobalt) = send / AI commit ·
 * secondary = supporting · ghost = toolbar / low emphasis · danger / danger-ghost = destructive.
 */
export type ButtonVariant = "primary" | "accent" | "secondary" | "ghost" | "danger" | "danger-ghost";
export type ButtonSize = "md" | "sm";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-ink text-on-ink hover:bg-ink-raised",
  accent: "bg-accent text-on-accent hover:bg-accent-hover",
  secondary: "border border-line-strong bg-surface text-primary hover:bg-subtle",
  ghost: "text-secondary hover:bg-hover hover:text-primary",
  // API Integrations: Disconnect (Figma dialog 71:4070 / drawer 69:2342).
  danger: "bg-danger-fg text-on-ink hover:bg-danger",
  "danger-ghost": "text-danger-fg hover:bg-danger-subtle",
};

const sizes: Record<ButtonSize, string> = {
  md: "h-10 gap-2 px-4 text-label",
  sm: "h-8 gap-2 px-3 text-label-sm",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  block = false,
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  className?: string;
} = {}) {
  return cn(
    "inline-flex shrink-0 cursor-pointer select-none items-center justify-center whitespace-nowrap rounded-full transition-colors duration-150",
    "outline-none focus-visible:shadow-focus-ring",
    "disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60",
    variants[variant],
    sizes[size],
    block && "w-full",
    className,
  );
}

type Common = { variant?: ButtonVariant; size?: ButtonSize; block?: boolean };

export function Button({
  variant,
  size,
  block,
  className,
  type = "button",
  ...props
}: Common & ComponentProps<"button">) {
  return (
    <button type={type} className={buttonClasses({ variant, size, block, className })} {...props} />
  );
}

export function ButtonLink({
  variant,
  size,
  block,
  className,
  ...props
}: Common & ComponentProps<typeof Link>) {
  return <Link className={buttonClasses({ variant, size, block, className })} {...props} />;
}
