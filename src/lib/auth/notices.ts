import type { AlertTone } from "@/components/ui/alert";

/**
 * Every message the auth screens can show. Copy for pending / rejected comes from the
 * Figma "Log in — awaiting approval" (8:323) and "Log in — not approved" (8:404) frames.
 * Messages never reveal whether an email is registered: account state is only shown
 * after the password has been verified.
 */
export const AUTH_NOTICES = {
  pending: {
    tone: "warning",
    title: "Awaiting confirmation",
    message: "Your request is still being reviewed. You can log in as soon as it is approved.",
  },
  rejected: {
    tone: "danger",
    title: "Request not approved",
    message: "This access request was not approved. Contact us if you think this is a mistake.",
  },
  invalid: {
    tone: "danger",
    title: "Could not log you in",
    message: "Check your email and password and try again.",
  },
  unconfirmed: {
    tone: "info",
    title: "Confirm your email first",
    message: "Open the confirmation link we emailed you, then log in again.",
  },
  rate_limited: {
    tone: "danger",
    title: "Too many attempts",
    message: "Wait a few minutes, then try again.",
  },
  error: {
    tone: "danger",
    title: "Something went wrong",
    message: "Please try again in a moment.",
  },
  link_invalid: {
    tone: "danger",
    title: "This link no longer works",
    message: "Links work once, for one hour, in the browser you requested them from. Request a new one.",
  },
  password_updated: {
    tone: "success",
    title: "Password updated",
    message: "Log in with your new password.",
  },
  signed_out: {
    tone: "success",
    title: "You are logged out",
    message: "You are logged out of Earning AI and its tools. Log in again to continue.",
  },
} as const satisfies Record<string, { tone: AlertTone; title: string; message: string }>;

export type AuthNotice = keyof typeof AUTH_NOTICES;

/** Notices that may arrive through ?notice= on /login (from redirects). */
const URL_NOTICES: readonly AuthNotice[] = ["pending", "rejected", "link_invalid", "password_updated", "signed_out"];

export function parseNotice(value: string | string[] | undefined): AuthNotice | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return URL_NOTICES.find((n) => n === v);
}
