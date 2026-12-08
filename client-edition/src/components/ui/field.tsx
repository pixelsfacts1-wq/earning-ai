"use client";

import { useId, useState, type ComponentProps } from "react";
import { cn } from "./cn";
import { Icon } from "./icon";

/**
 * Figma "Field" (8:206). Labelled form field: Single for inputs, Multi for textareas.
 * Focus adds the accent border + Focus/Accent ring. Errors render under the box.
 */
type BaseProps = {
  label: string;
  error?: string;
  hint?: string;
  className?: string;
};

const boxClasses = (invalid: boolean, multi = false) =>
  cn(
    "flex w-full gap-2 rounded-sm border bg-surface px-3 py-2.5 transition-[border-color,box-shadow] duration-150",
    multi ? "min-h-[88px] items-start" : "items-center",
    invalid
      ? "border-danger focus-within:shadow-[0_0_0_4px_rgb(214_69_61/0.12)]"
      : "border-line-strong focus-within:border-accent focus-within:shadow-focus-accent",
  );

// 16px on phones stops iOS Safari from zooming into focused fields; Body/Default (14px) from sm up.
const controlClasses =
  "min-w-0 flex-1 bg-transparent text-body text-primary outline-none placeholder:text-tertiary max-sm:text-[16px]";

function FieldShell({
  id,
  label,
  error,
  hint,
  className,
  children,
}: BaseProps & { id: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex w-full flex-col gap-1.5", className)}>
      <label htmlFor={id} className="w-fit text-label-sm text-secondary">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-body-sm text-danger-fg">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-body-sm text-tertiary">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function describedBy(id: string, error?: string, hint?: string) {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

export function TextField({
  label,
  error,
  hint,
  className,
  id: idProp,
  type = "text",
  ...props
}: BaseProps & Omit<ComponentProps<"input">, "className">) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const isPassword = type === "password";
  const [visible, setVisible] = useState(false);

  return (
    <FieldShell id={id} label={label} error={error} hint={hint} className={className}>
      <div className={boxClasses(Boolean(error))}>
        <input
          id={id}
          type={isPassword && visible ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, hint)}
          className={cn(controlClasses, "h-5")}
          {...props}
        />
        {isPassword ? (
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "Hide password" : "Show password"}
            aria-pressed={visible}
            aria-controls={id}
            className={cn(
              "-m-1 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-xs outline-none transition-opacity focus-visible:shadow-focus-ring",
              visible ? "opacity-100" : "opacity-100 hover:opacity-70",
            )}
          >
            <Icon name="eye" size={16} className={visible ? "opacity-50" : undefined} />
          </button>
        ) : null}
      </div>
    </FieldShell>
  );
}

export function TextAreaField({
  label,
  error,
  hint,
  className,
  id: idProp,
  ...props
}: BaseProps & Omit<ComponentProps<"textarea">, "className">) {
  const autoId = useId();
  const id = idProp ?? autoId;
  return (
    <FieldShell id={id} label={label} error={error} hint={hint} className={className}>
      <div className={boxClasses(Boolean(error), true)}>
        <textarea
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, hint)}
          className={cn(controlClasses, "min-h-[66px] resize-none [field-sizing:content]")}
          {...props}
        />
      </div>
    </FieldShell>
  );
}
