import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { ChartTips } from "@/components/ChartTips";
import { BLUE, ORANGE, Columns, HBars, Meter } from "@/components/charts";
import { STAGES, money, dateOnly, PAY_STATUS } from "@/lib/fmt";

export const metadata = { title: "My numbers" };
type N = { name: string; target: number; calls_today: number; reached_today: number; calls_month: number; reached_month: number; clients_month: number; cash_month: number; late: number; uncalled: number; stages: Record<string, number>; daily: { d: string; calls: number; reached: number }[] };
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

// A rep sees only their own numbers. The admin can open any rep's page from the dashboard.
export default async function Me({ searchParams }: { searchParams: Promise<{ rep?: string }> }) {
  const me = await requireStaff();
  const { rep } = await searchParams;
  const uid = me.role === "admin" && rep ? rep : me.id;
  const own = uid === me.id;
  const sb = await db();
  const [{ data }, { data: pays }] = await Promise.all([
    sb.rpc("rep_numbers", { p_user: uid }),
    sb.from("payments").select("id,amount,currency,paid_on,status,reject_reason,client_id,clients!inner(business_name,owner_id)").eq("clients.owner_id", uid).order("created_at", { ascending: false }).limit(12),
  ]);
  const n = data as N | null;
  if (!n) return <Shell me={me} active="My numbers" title="My numbers"><p className="lm-err">The numbers did not load.</p></Shell>;
  const day = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(new Date(`${iso}T00:00:00Z`));
  const left = Math.max(0, n.target - n.calls_today);
  return (
    <Shell me={me} active={own ? "My numbers" : "Dashboard"} title={own ? "My numbers" : n.name}>
      <ChartTips />
      {n.target > 0 && (
        <section className="card lm-goal">
          <div className="row"><b>{n.calls_today} of {n.target} calls today</b><span className="muted">{left ? `${left} to go` : "Target done"}</span></div>
          <Meter value={n.calls_today} max={n.target} />
          <div className="muted">{n.reached_today} reached. {n.uncalled ? `${n.uncalled} new lead${n.uncalled === 1 ? "" : "s"} never called. ` : ""}{n.late ? `${n.late} call${n.late === 1 ? "" : "s"} late.` : "No late calls."}</div>
          {own && <Link href="/queue" className="btn btn-pri">Go to next call</Link>}
        </section>
      )}
      <div className="stats lm-stats" style={{ ["--cols" as string]: "repeat(4, 1fr)" }}>
        <div className="stat"><div className="stat-k">Clients closed this month</div><div className="stat-v">{n.clients_month}</div></div>
        <div className="stat"><div className="stat-k">Money confirmed this month</div><div className="stat-v">{money(n.cash_month)}</div></div>
        <div className="stat"><div className="stat-k">Calls this month</div><div className="stat-v">{n.calls_month}</div></div>
        <div className="stat"><div className="stat-k">Reached</div><div className="stat-v">{pct(n.reached_month, n.calls_month)}</div></div>
      </div>
      <div className="lm-dash">
        <section className="card">
          <div className="card-h"><div><b>Calls per day</b><div className="card-s">Last 14 days</div></div><div className="legend"><span><i style={{ background: BLUE }} />Reached</span><span><i style={{ background: ORANGE }} />No answer</span></div></div>
          <Columns bins={n.daily.map((d) => ({ key: d.d, short: day(d.d, { day: "numeric", month: "short" }), label: day(d.d, { weekday: "short", day: "numeric", month: "short" }), a: d.reached, b: d.calls - d.reached }))}
            a={{ label: "reached", color: BLUE }} b={{ label: "no answer", color: ORANGE }} />
        </section>
        <section className="card">
          <div className="card-h"><b>{own ? "My leads by stage" : "Leads by stage"}</b></div>
          <HBars rows={STAGES.map((s) => ({ label: s.label, n: n.stages[s.id] ?? 0, href: `/leads?stage=${s.id}${own ? "" : `&owner=${uid}`}` }))} unit="leads" empty="No leads yet." />
        </section>
        <section className="card lm-span2">
          <div className="card-h"><div><b>Payments</b><div className="card-s">{own && me.role === "rep" ? "The admin confirms each one once the money is in the account" : "Newest first"}</div></div></div>
          <div className="lm-docs">
            {(pays ?? []).map((p) => (
              <Link key={p.id} href={`/clients/${p.client_id}`} className="rowcard">
                <div className="rowcard-b"><div className="row"><b>{(p.clients as unknown as { business_name: string }).business_name}</b><span className={`tag ${PAY_STATUS[p.status].tone}`}>{PAY_STATUS[p.status].label}</span></div>
                  <div className="muted">{money(p.amount, p.currency)}, paid {dateOnly(p.paid_on)}{p.reject_reason ? `. ${p.reject_reason}` : ""}</div></div>
              </Link>
            ))}
            {!pays?.length && <p className="muted">No payments yet.</p>}
          </div>
        </section>
      </div>
    </Shell>
  );
}
