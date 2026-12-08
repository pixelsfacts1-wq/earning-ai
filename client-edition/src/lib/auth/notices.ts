import type { AlertTone } from "@/components/ui/alert";

/** Every message the PIN screens can show. */
export const AUTH_NOTICES = {
  invalid: {
    tone: "danger",
    title: "Wrong PIN",
    message: "That PIN is not right. Check it and try again.",
  },
  locked: {
    tone: "danger",
    title: "Too many wrong attempts",
    message: "This site is locked for a while to keep it safe. Try again later, or reset your PIN.",
  },
  rate_limited: {
    tone: "danger",
    title: "Too many attempts",
    message: "Wait a few minutes, then try again.",
  },
  bad_code: {
    tone: "danger",
    title: "Code not recognised",
    message: "Check the recovery code (or owner key) and try again.",
  },
  already_set: {
    tone: "info",
    title: "A PIN is already set",
    message: "This site already has an owner PIN. Log in with it, or reset it if you forgot it.",
  },
  error: {
    tone: "danger",
    title: "Something went wrong",
    message: "Please try again in a moment.",
  },
  session_ended: {
    tone: "info",
    title: "Enter your PIN",
    message: "For your security, the PIN is asked again after you close the browser or after 12 hours.",
  },
  signed_out: {
    tone: "success",
    title: "You are logged out",
    message: "You are logged out of Earning AI and its tools. Enter your PIN to continue.",
  },
} as const satisfies Record<string, { tone: AlertTone; title: string; message: string }>;

export type AuthNotice = keyof typeof AUTH_NOTICES;

/** Notices that may arrive through ?notice= on /login (from redirects). */
const URL_NOTICES: readonly AuthNotice[] = ["signed_out", "session_ended", "already_set"];

export function parseNotice(value: string | string[] | undefined): AuthNotice | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return URL_NOTICES.find((n) => n === v);
}
