import type { ActionError } from "@/app/admin/integrations/actions";

/** Client copy for action errors (the server only ever returns these codes). */
export const ACTION_ERRORS: Record<ActionError, string> = {
  invalid: "Check the highlighted fields and try again.",
  rate_limited: "Too many requests in a minute. Wait a minute and try again.",
  not_found: "This integration no longer exists. Refresh the page.",
  key_required: "Paste a key first.",
  key_for_new_url:
    "To use a different base URL, paste the key again. Saved keys are never sent to a new address.",
  connection_not_supported: "This provider can't be connected that way. Pick API or MCP again.",
  name_taken: "You already have an API with this name.",
  setup: "Keys can't be saved yet: the server is missing INTEGRATIONS_ENCRYPTION_KEY. Ask whoever deploys Earning AI to add it.",
  test_failed: "The connection test failed, so nothing was saved.",
  failed: "Something went wrong and nothing was saved. Try again.",
};
