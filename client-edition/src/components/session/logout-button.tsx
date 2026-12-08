import { logoutAction } from "@/app/actions/auth";
import { Button, type ButtonVariant } from "@/components/ui/button";

/** Logs out through a POST server action (never a GET link, so it cannot be triggered cross-site). */
export function LogoutButton({ variant = "secondary" }: { variant?: ButtonVariant }) {
  return (
    <form action={logoutAction}>
      <Button type="submit" variant={variant}>
        Log out
      </Button>
    </form>
  );
}
