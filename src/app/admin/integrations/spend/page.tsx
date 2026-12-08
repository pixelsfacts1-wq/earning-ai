import { redirect } from "next/navigation";

/** /admin/integrations/spend has no page of its own: the overview is the Spend tab. */
export default function SpendIndex() {
  redirect("/admin/integrations?view=spend");
}
