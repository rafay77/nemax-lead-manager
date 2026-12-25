import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const csvCell = (v: unknown) => {
  let s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s.]+$/.test(s)) s = "'" + s; // text from a public form must not run as an Excel formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(req: Request) {
  const sb = await db();
  const { data, error } = await sb.rpc("backup_export");
  if (error) return NextResponse.json({ error: error.message }, { status: 403 });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  if (new URL(req.url).searchParams.get("format") === "csv") {
    const rows = (data.leads ?? []) as Record<string, unknown>[];
    const cols = rows.length ? Object.keys(rows[0]) : [];
    const body = "\ufeff" + [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n");
    return new NextResponse(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="nemax-leads-${stamp}.csv"` } });
  }
  return new NextResponse(JSON.stringify(data), {
    headers: { "content-type": "application/json", "content-disposition": `attachment; filename="nemax-lead-manager-backup-${stamp}.json"` },
  });
}
