import { db } from "@/lib/supabase";
import { invoice } from "@/lib/pkdocs/templates.js";
import { ASSETS, clientBlock, htmlResponse, longDate, planKey } from "@/lib/pkdocs/render";

export const dynamic = "force-dynamic";
type Item = { description: string; qty: number; rate: number };

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await db();
  const { data: inv } = await sb.from("invoices").select("*, clients(*)").eq("id", Number(id)).maybeSingle();
  if (!inv) return new Response("Not found", { status: 404 });
  const c = inv.clients as Record<string, string | number | null>;
  const [{ data: k }, { count }] = await Promise.all([
    sb.from("contracts").select("number").eq("client_id", c.id).neq("status", "cancelled").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("invoices").select("id", { count: "exact", head: true }).eq("client_id", c.id).lt("created_at", inv.created_at),
  ]);
  const month = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", month: "long", year: "numeric" }).format(new Date(inv.issue_date));
  return htmlResponse(invoice({
    sample: false, first: !count, ref: inv.number, date: longDate(inv.issue_date), due: longDate(inv.due_date), agreement: k?.number ?? null, plan: planKey(c.plan as string),
    period: month, client: clientBlock(c), taxRate: Number(inv.tax_rate) || 0, paid: inv.status === "paid" ? Number(inv.total) : 0,
    items: ((inv.items ?? []) as Item[]).map((i) => ({ name: i.description, qty: i.qty, rate: i.rate })),
  }, ASSETS));
}
