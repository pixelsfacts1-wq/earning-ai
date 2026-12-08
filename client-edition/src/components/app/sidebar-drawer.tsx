"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/icon";
import { Logo } from "@/components/ui/logo";
import { AppSidebar, type SidebarUser } from "./app-sidebar";

/**
 * Below 1024px the AppSidebar collapses into this drawer (not in Figma). It is a native modal
 * <dialog>: focus is trapped inside, the page behind is inert, Escape and the backdrop close
 * it, and focus returns to the menu button.
 */
export function SidebarDrawer({ user, pendingCount }: { user: SidebarUser; pendingCount: number }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Close when the route changes (also covers browser back/forward).
  const [shownFor, setShownFor] = useState(pathname);
  if (shownFor !== pathname) {
    setShownFor(pathname);
    setOpen(false);
  }

  // Close if the viewport grows past the breakpoint while open.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = () => mq.matches && setOpen(false);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return (
    <>
      <button
        type="button"
        aria-label="Open menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line bg-surface outline-none transition-colors duration-150 hover:bg-subtle focus-visible:shadow-focus-ring lg:hidden"
      >
        <Icon name="list" />
      </button>
      <dialog
        ref={dialogRef}
        aria-label="Menu"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          // A click on the ::backdrop targets the dialog element itself.
          if (e.target === e.currentTarget) setOpen(false);
        }}
        className="m-0 h-dvh max-h-dvh w-[min(272px,100vw)] max-w-none bg-transparent p-4 backdrop:bg-ink/40 lg:hidden"
      >
        <AppSidebar
          user={user}
          pendingCount={pendingCount}
          onNavigate={() => setOpen(false)}
          className="h-full shadow-overlay"
          header={
            <div className="flex w-full items-center justify-between gap-2">
              <Logo tone="ink" />
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setOpen(false)}
                className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full outline-none transition-colors duration-150 hover:bg-ink-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
              >
                <Icon name="x-on-ink" />
              </button>
            </div>
          }
        />
      </dialog>
    </>
  );
}
