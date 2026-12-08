"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { decideAction, type DecisionResult } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { useDecisionFeedback } from "./decision-feedback";

type Decision = "approved" | "rejected";

const ERRORS: Record<Extract<DecisionResult, { ok: false }>["error"], string> = {
  invalid: "That request could not be read. Refresh the page and try again.",
  not_found: "This request no longer exists or can no longer be changed. Refresh the page.",
  rate_limited: "Too many decisions in a short time. Wait a minute and try again.",
  failed: "The decision was not saved. Try again.",
};

/**
 * Approve / Reject for one request row (Figma EA/RequestRow "Actions", 180px, 32px buttons).
 * mode "pending": Reject (confirm) + Approve. "approved": Revoke access (confirm).
 * "rejected": Approve. Calls the decideAction server action; the server re-checks everything.
 */
export function DecisionActions({
  userId,
  name,
  mode,
}: {
  userId: string;
  name: string;
  mode: "pending" | "approved" | "rejected";
}) {
  const report = useDecisionFeedback();
  const [isPending, startTransition] = useTransition();
  const [inFlight, setInFlight] = useState<Decision | null>(null);
  const [confirming, setConfirming] = useState(false);

  function decide(decision: Decision) {
    setConfirming(false);
    setInFlight(decision);
    startTransition(async () => {
      let result: DecisionResult;
      try {
        result = await decideAction({ userId, decision });
      } catch {
        result = { ok: false, error: "failed" };
      }
      setInFlight(null);
      if (result.ok) {
        report(
          result.decision === "approved"
            ? { tone: "success", title: `${result.name} approved`, body: "They can log in to Earning AI now." }
            : mode === "approved"
              ? {
                  tone: "success",
                  title: `Access revoked for ${result.name}`,
                  body: "They can no longer open the tools. You can approve them again from the Rejected tab.",
                }
              : {
                  tone: "success",
                  title: `${result.name} rejected`,
                  body: "They will be told their request was not approved. You can change this from the Rejected tab.",
                },
        );
      } else {
        report({ tone: "danger", title: `Could not update ${name}`, body: ERRORS[result.error] });
      }
    });
  }

  const busy = isPending || inFlight !== null;

  return (
    <div className="flex shrink-0 items-center justify-end gap-2">
      {mode !== "rejected" ? (
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          aria-label={mode === "approved" ? `Revoke access for ${name}` : `Reject ${name}`}
          onClick={() => setConfirming(true)}
        >
          {inFlight === "rejected" ? (mode === "approved" ? "Revoking…" : "Rejecting…") : mode === "approved" ? "Revoke access" : "Reject"}
        </Button>
      ) : null}
      {mode !== "approved" ? (
        <Button
          variant="primary"
          size="sm"
          disabled={busy}
          aria-label={`Approve ${name}`}
          onClick={() => decide("approved")}
        >
          {inFlight === "approved" ? "Approving…" : "Approve"}
        </Button>
      ) : null}
      {confirming ? (
        <ConfirmReject
          name={name}
          revoke={mode === "approved"}
          onCancel={() => setConfirming(false)}
          onConfirm={() => decide("rejected")}
        />
      ) : null}
    </div>
  );
}

/** Modal confirm for Reject / Revoke (not in Figma; built from Button + tokens). */
function ConfirmReject({
  name,
  revoke,
  onCancel,
  onConfirm,
}: {
  name: string;
  revoke: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal(); // focuses the first button (Cancel)
    return () => dialog?.close();
  }, []);

  const titleId = useId();

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      className="m-auto w-[min(420px,calc(100vw-32px))] max-w-none rounded-lg bg-surface p-0 text-left shadow-overlay backdrop:bg-ink/40"
    >
      <div className="flex flex-col gap-4 p-6 max-sm:p-5">
        <div className="flex flex-col gap-1 break-words">
          <h2 id={titleId} className="text-h2 text-primary">
            {revoke ? `Revoke access for ${name}?` : `Reject ${name}?`}
          </h2>
          <p className="text-body text-secondary">
            {revoke
              ? "They will lose access to every tool straight away. You can approve them again later from the Rejected tab."
              : "They won't be able to log in. You can approve them later from the Rejected tab."}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onConfirm}>
            {revoke ? "Revoke access" : "Reject"}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
