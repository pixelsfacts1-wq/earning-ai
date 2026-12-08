"use client";

import { useEffect } from "react";

/** Scrolls the deep-linked provider row (?provider=<id>) into view once. */
export function ScrollToProvider({ id }: { id: string }) {
  useEffect(() => {
    document.getElementById(id)?.scrollIntoView({ block: "center" });
  }, [id]);
  return null;
}
