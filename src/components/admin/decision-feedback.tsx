"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";

type Feedback = { tone: "success" | "danger"; title: string; body?: string; key: number } | null;

const FeedbackContext = createContext<(f: Omit<NonNullable<Feedback>, "key">) => void>(() => {});

export const useDecisionFeedback = () => useContext(FeedbackContext);

/**
 * Holds the outcome of the last Approve / Reject. The message sits in a polite live region
 * that exists before any decision (so screen readers announce it) and receives focus, because
 * the row whose button was pressed moves to another list and its button disappears.
 */
export function DecisionFeedbackProvider({ children }: { children: ReactNode }) {
  const [feedback, setFeedback] = useState<Feedback>(null);
  const regionRef = useRef<HTMLDivElement>(null);

  const report = useCallback((f: Omit<NonNullable<Feedback>, "key">) => {
    setFeedback({ ...f, key: Date.now() });
  }, []);

  useEffect(() => {
    if (feedback) regionRef.current?.focus({ preventScroll: false });
  }, [feedback]);

  return (
    <FeedbackContext.Provider value={report}>
      <div ref={regionRef} tabIndex={-1} aria-live="polite" aria-atomic="true" className="outline-none empty:hidden">
        {feedback ? (
          <Alert key={feedback.key} tone={feedback.tone} title={feedback.title}>
            {feedback.body}
          </Alert>
        ) : null}
      </div>
      {children}
    </FeedbackContext.Provider>
  );
}
