"use client";

import { useEffect, useRef } from "react";

/**
 * After a failed submit, moves keyboard focus to the first invalid field (or to the alert
 * when the error is form-level), so screen-reader and keyboard users land on the problem.
 */
export function useFocusFirstError<T>(state: T) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!state || !ref.current) return;
    const target =
      ref.current.querySelector<HTMLElement>("[aria-invalid='true']") ??
      ref.current.querySelector<HTMLElement>("[role='alert'],[role='status']");
    if (target) {
      if (!target.matches("input,textarea")) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: false });
    }
  }, [state]);
  return ref;
}
