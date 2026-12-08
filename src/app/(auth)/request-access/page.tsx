import type { Metadata } from "next";
import { RequestAccessForm } from "@/components/auth/request-access-form";

export const metadata: Metadata = { title: "Request access" };

export default function RequestAccessPage() {
  return <RequestAccessForm />;
}
