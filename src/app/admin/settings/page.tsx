import type { Metadata } from "next";
import { Suspense } from "react";
import { Avatar, avatarToneFor } from "@/components/app/avatar";
import { PageHeader } from "@/components/app/page-header";
import { listAdmins } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Settings" };

/**
 * /admin/settings: not in Figma. There are no editable settings yet, so this page only
 * explains, read-only, how admin access and approvals work. Built from PageHeader + the
 * RequestRow card style.
 */
export default function SettingsPage() {
  return (
    <>
      <PageHeader
        title="Settings"
        subtitle="How admin access and approvals work. Nothing here can be changed from the app yet."
      />
      <Suspense fallback={<div aria-busy="true" className="flex-1" />}>
        <SettingsContent />
      </Suspense>
    </>
  );
}

// Pages render in parallel with their layout: this content is gated by its own requireAdmin().
async function SettingsContent() {
  const me = await requireAdmin();
  const admins = await listAdmins();

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <section aria-labelledby="admins-heading" className="flex flex-col gap-4 rounded-lg bg-surface p-6 max-sm:p-5">
        <div className="flex flex-col gap-1">
          <h2 id="admins-heading" className="text-h2 text-primary">
            Admins
          </h2>
          <p className="max-w-readable text-body text-secondary">
            Admin access comes from the <code className="font-mono text-mono-sm text-primary">ADMIN_EMAILS</code>{" "}
            environment variable on the server. To add or remove an admin, change that list in the hosting
            settings and redeploy. A new admin sets their password from the email link they receive.
          </p>
        </div>
        <ul aria-label="Current admins" className="flex flex-col gap-2">
          {admins.map((a) => {
            const name = a.full_name.trim() || a.email;
            return (
              <li key={a.id} className="flex min-w-0 items-center gap-3 rounded-md bg-subtle px-4 py-3">
                <Avatar name={name} size={40} tone={a.id === me.id ? "lime" : avatarToneFor(a.id)} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5 break-words">
                  <p className="text-label text-primary">
                    {name}
                    {a.id === me.id ? <span className="text-secondary"> (you)</span> : null}
                  </p>
                  <p className="text-body-sm text-secondary">{a.email}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="approvals-heading" className="flex flex-col gap-1 rounded-lg bg-surface p-6 max-sm:p-5">
        <h2 id="approvals-heading" className="text-h2 text-primary">
          Approvals
        </h2>
        <ul className="flex max-w-readable list-disc flex-col gap-1 pl-5 text-body text-secondary">
          <li>Every new sign-up waits in Access requests until an admin approves or rejects it.</li>
          <li>Approved people can log in straight away. Rejected people are told their request was not approved.</li>
          <li>A decision can be changed later from the Approved or Rejected tab, and takes effect on their next page load.</li>
          <li>People are not emailed about decisions yet.</li>
        </ul>
      </section>
    </div>
  );
}
