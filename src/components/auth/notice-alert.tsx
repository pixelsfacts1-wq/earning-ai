import { Alert } from "@/components/ui/alert";
import { AUTH_NOTICES, type AuthNotice } from "@/lib/auth/notices";

export function NoticeAlert({ notice }: { notice?: AuthNotice }) {
  if (!notice) return null;
  const n = AUTH_NOTICES[notice];
  return (
    <Alert tone={n.tone} title={n.title}>
      {n.message}
    </Alert>
  );
}
