import { getCurrentUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";

/** CSV export of leads or payments. RLS decides the rows (members get only their own payments). */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.profile.status !== "approved") return new Response("Not found", { status: 404 });
  const type = new URL(request.url).searchParams.get("type") === "payments" ? "payments" : "leads";
  const supabase = await createClient();

  // Neutralise spreadsheet formulas (CSV injection) and quote every cell.
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? "" : Array.isArray(v) ? v.join("; ") : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  let header: string[];
  let rows: unknown[][];
  if (type === "leads") {
    const { data } = await supabase.from("kpi_leads").select("name,company,title,phone,email,location,source,stage,service,expected_value,tags,lost_reason,created_at,last_activity_at").order("created_at", { ascending: false }).limit(5000);
    header = ["Name", "Company", "Title", "Phone", "Email", "Location", "Source", "Stage", "Service", "Expected value", "Tags", "Lost reason", "Created", "Last activity"];
    rows = (data ?? []).map((r) => [r.name, r.company, r.title, r.phone, r.email, r.location, r.source, r.stage, r.service, r.expected_value, r.tags, r.lost_reason, r.created_at, r.last_activity_at]);
  } else {
    const { data } = await supabase.from("kpi_payments").select("amount,service,status,due_date,received_at,method,reference,kpi_leads(name)").order("created_at", { ascending: false }).limit(5000);
    header = ["Lead", "Service", "Amount", "Status", "Due", "Received", "Method", "Reference"];
    rows = (data ?? []).map((r) => [(r.kpi_leads as { name?: string } | null)?.name, r.service, r.amount, r.status, r.due_date, r.received_at, r.method, r.reference]);
  }
  const csv = [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  return new Response(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="kpi-${type}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
