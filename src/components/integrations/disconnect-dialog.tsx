"use client";

import { useId, useState, useTransition } from "react";
import { disconnectIntegrationAction } from "@/app/admin/integrations/actions";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { AdminIntegrationView } from "@/lib/integrations/store";
import { ACTION_ERRORS } from "./messages";
import { DialogHeader, Modal } from "./modal";
import { AppChip } from "./parts";

/** Figma "Dialog/Disconnect" (71:4022). Confirms, then deletes the saved key. */
export function DisconnectDialog({
  item,
  fallbackName,
  onCancel,
  onDone,
}: {
  item: AdminIntegrationView;
  /** Next connected AI model the apps switch to (AI models only), or null. */
  fallbackName: string | null;
  onCancel: () => void;
  onDone: (message: { title: string; body: string }) => void;
}) {
  const titleId = useId();
  const descId = useId();
  const [pending, startTransition] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);

  const isAi = item.category === "ai_models";
  const consequence =
    item.usedBy.length === 0
      ? null
      : isAi
        ? fallbackName
          ? `They’ll switch to ${fallbackName}, your next connected AI model.`
          : "They won’t have an AI model until you connect another one."
        : "They can’t use it until you connect it again.";

  function confirm() {
    setProblem(null);
    startTransition(async () => {
      try {
        const res = await disconnectIntegrationAction({ target: item.target });
        if (res.ok) {
          onDone({
            title: `${res.name} disconnected`,
            body: "The saved key was deleted. Revoke it at the provider too if you no longer need it.",
          });
        } else setProblem(ACTION_ERRORS[res.error]);
      } catch {
        setProblem(ACTION_ERRORS.failed);
      }
    });
  }

  return (
    <Modal labelledBy={titleId} describedBy={descId} onClose={onCancel} width={480}>
      <DialogHeader
        titleId={titleId}
        descriptionId={descId}
        icon={
          <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-warning-subtle">
            <Icon name="api/trash-warning" />
          </div>
        }
        title={`Disconnect ${item.name}?`}
        subtitle="Earning AI deletes the saved key. You can connect again any time with a new key."
        onClose={onCancel}
      />
      <div className="flex w-full flex-col gap-5 px-6 pt-1 max-sm:px-5">
        <div className="flex w-full flex-col gap-3">
          {item.usedBy.length > 0 ? (
            <>
              <p className="text-body text-secondary">These tools will stop using {item.name} right away:</p>
              <ul className="flex flex-wrap gap-1.5" aria-label="Affected tools">
                {item.usedBy.map((slug) => (
                  <li key={slug}>
                    <AppChip slug={slug} withIcon />
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-body text-secondary">No tools use {item.name} right now.</p>
          )}
          <p className="text-caption text-tertiary">
            {consequence ? `${consequence} ` : ""}Your key still works at {item.name} — revoke it there if you no longer
            need it.
          </p>
          {problem ? (
            <p role="alert" className="text-caption text-danger-fg">
              {problem}
            </p>
          ) : null}
        </div>
        <div className="flex w-full flex-wrap items-start justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={pending} data-autofocus>
            Cancel
          </Button>
          <Button variant="danger" onClick={confirm} disabled={pending}>
            <Icon name="api/trash-on-ink" />
            {pending ? "Disconnecting…" : "Disconnect"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
