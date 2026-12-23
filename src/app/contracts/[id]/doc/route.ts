import { db } from "@/lib/supabase";
import { contract, PLANS } from "@/lib/pkdocs/templates.js";
import { ASSETS, clientBlock, htmlResponse, longDate, planKey } from "@/lib/pkdocs/render";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await db();
  const { data: k } = await sb.from("contracts").select("number,created_at,clients(*)").eq("id", Number(id)).maybeSingle();
  if (!k) return new Response("Not found", { status: 404 });
  const c = k.clients as unknown as Record<string, string | number | null>;
  const key = planKey(c.plan as string);
  if (!key) return new Response(`This client's plan "${c.plan ?? ""}" is not Starter, Growth or Max. Use the editable contract text instead.`, { status: 400 });
  const terms: Record<string, number> = {};
  if (c.monthly_fee != null && Number(c.monthly_fee) !== PLANS[key].monthly) terms.monthly = Number(c.monthly_fee);
  if (c.setup_fee != null && Number(c.setup_fee) !== PLANS[key].setup) terms.setup = Number(c.setup_fee);
  return htmlResponse(contract({
    sample: false, ref: k.number, date: longDate(k.created_at), start: longDate(c.start_date as string), plan: key, terms, client: clientBlock(c),
  }, ASSETS));
}
