"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import { Icon } from "@/components/ui/icon";

/**
 * Native modal <dialog> wrappers for the provider panel (drawer) and the confirm / Add API
 * dialogs. showModal() gives a real focus trap, makes the page behind inert, closes on Escape
 * (we route it through onClose) and restores focus to the opener when it closes. The Figma
 * frames draw these as full screens with an ink/40 scrim; the ::backdrop is that scrim.
 */
function useShowModal() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    // The dialog is unmounted rather than closed, so the browser cannot restore focus itself.
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (d && !d.open) {
      d.showModal();
      // showModal() focuses the first focusable element; prefer the one marked data-autofocus.
      d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    return () => {
      d?.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return ref;
}

function handlers(onClose: () => void) {
  return {
    onCancel: (e: React.SyntheticEvent) => {
      e.preventDefault();
      onClose();
    },
    onClick: (e: React.MouseEvent<HTMLDialogElement>) => {
      // A click on the ::backdrop targets the dialog element itself.
      if (e.target === e.currentTarget) onClose();
    },
  };
}

/** Figma "Drawer" (69:2241): 520px, 16px from the top/right/bottom edges, radius/xl, Elevation/Drawer. */
export function Drawer({
  labelledBy,
  onClose,
  children,
}: {
  labelledBy: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useShowModal();
  const m = handlers(onClose);
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={m.onCancel}
      onClick={m.onClick}
      className="m-0 ml-auto h-dvh max-h-dvh w-[min(552px,100vw)] max-w-none bg-transparent p-4 backdrop:bg-[rgb(22_23_29/0.4)] max-sm:p-2"
    >
      <div className="flex h-full flex-col gap-4 overflow-y-auto rounded-xl bg-surface p-6 shadow-drawer max-sm:p-5">
        {children}
      </div>
    </dialog>
  );
}

/** Figma "Dialog/*" (71:4022, 71:4130): radius/xl, Elevation/Overlay, 24px bottom padding. */
export function Modal({
  labelledBy,
  describedBy,
  onClose,
  width,
  children,
}: {
  labelledBy: string;
  describedBy?: string;
  onClose: () => void;
  width: 480 | 560;
  children: ReactNode;
}) {
  const ref = useShowModal();
  const m = handlers(onClose);
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={m.onCancel}
      onClick={m.onClick}
      className={cn(
        "m-auto max-h-[calc(100dvh-32px)] max-w-none overflow-y-auto rounded-xl bg-surface p-0 pb-6 text-left shadow-overlay backdrop:bg-[rgb(22_23_29/0.4)]",
        width === 480 ? "w-[min(480px,calc(100vw-32px))]" : "w-[min(560px,calc(100vw-32px))]",
      )}
    >
      {children}
    </dialog>
  );
}

/** Figma "DialogHeader" (71:3883): 40px icon badge, H2 title + caption, 40px subtle close button. */
export function DialogHeader({
  titleId,
  descriptionId,
  icon,
  title,
  subtitle,
  onClose,
}: {
  titleId: string;
  descriptionId?: string;
  icon: ReactNode;
  title: ReactNode;
  subtitle: ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="flex w-full items-center gap-3 pt-5 pr-5 pb-3 pl-6 max-sm:pl-5">
      {icon}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 break-words">
        <h2 id={titleId} className="text-h2 text-primary">
          {title}
        </h2>
        <p id={descriptionId} className="text-caption text-tertiary">
          {subtitle}
        </p>
      </div>
      <CloseButton onClick={onClose} tone="subtle" />
    </div>
  );
}

export function CloseButton({ onClick, tone, label = "Close" }: { onClick: () => void; tone: "subtle" | "plain"; label?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full outline-none transition-colors duration-150 focus-visible:shadow-focus-ring",
        tone === "subtle" ? "bg-subtle hover:bg-hover" : "hover:bg-hover",
      )}
    >
      <Icon name={tone === "subtle" ? "api/x-primary" : "api/x"} />
    </button>
  );
}
