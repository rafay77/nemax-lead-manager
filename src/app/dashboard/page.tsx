import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { ChartTips } from "@/components/ChartTips";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Icon } from "@/components/Icon";
import { BLUE, GREEN, ORANGE, Columns, Funnel, HBars, Meter, n0, type Bin } from "@/components/charts";
import { bulkReassign } from "@/app/actions";
import { STAGES, OPEN_STAGES, money, mins, ago, cap } from "@/lib/fmt";

export const metadata = { title: "Dashboard" };

type Src = { source: string; leads: number; reached: number; qualified: number; clients: number; cash: number };
type Ad = { campaign: string | null; ad_set: string | null; leads: number; qualified: number; junk: number; clients: number; cash: number };
type Rep = { id: string; name: string; role: string; active: boolean; takes_leads: boolean; target: number; open: number; uncalled: number; late: number; calls_today: number; calls: number; reached: number; first_call_min: number | null; clients: number; cash: number };
type Day = { d: string; leads: number; calls: number; reached: number; cash: number };
type Data = {
  days: number; from: string; to: string; kpi: Record<string, number> & { last_lead: string | null };
  daily: Day[]; funnel: Record<string, number>; sources: Src[]; ads: Ad[]; industries: { industry: string; leads: number; qualified: number; clients: number }[];
  reps: Rep[]; stages: Record<string, number>; lost: { reason: string; n: number }[]; plans: { plan: string; n: number; mrr: number }[];
};

const PERIODS = [{ d: 1, label: "Today" }, { d: 7, label: "7 days" }, { d: 30, label: "30 days" }, { d: 90, label: "90 days" }];
const dm = (iso: string, o: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(new Date(`${iso}T00:00:00Z`));
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

function Delta({ now, prev, days }: { now: number; prev: number; days: number }) {
  const before = days === 1 ? "yesterday" : `the ${days} days before`;
  if (!prev) return <div className="stat-d">{now ? `none ${before}` : " "}</div>;
  const p = Math.round(((now - prev) / prev) * 100);
  return <div className={`stat-d ${p > 0 ? "up" : ""}`}>{p > 0 ? "▲" : p < 0 ? "▼" : ""} {p === 0 ? "same as" : `${Math.abs(p)}% vs`} {before}</div>;
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string; days?: string }> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const days = PERIODS.some((p) => String(p.d) === sp.days) ? Number(sp.days) : 30;
  const sb = await db();
  const [{ data, error }, { data: names }, { data: counts }] = await Promise.all([
    sb.rpc("admin_dashboard", { p_days: days }),
    sb.from("settings").select("value").eq("key", "ad_names").maybeSingle(),
    sb.rpc("lead_counts"),
  ]);
  if (error || !data) return <Shell me={me} active="Dashboard" title="Dashboard"><p className="lm-err">The numbers did not load: {error?.message}</p></Shell>;
  const D = data as Data, k = D.kpi, lc = (counts ?? {}) as Record<string, number>, adNames = (names?.value ?? {}) as Record<string, string>;

  // Up to a month: one column a day. Longer: one a week.
  const size = days > 31 ? 7 : 1;
  const groups: Day[][] = [];
  for (let i = D.daily.length; i > 0; i -= size) groups.unshift(D.daily.slice(Math.max(0, i - size), i));
  const bins = (f: (d: Day) => number, g?: (d: Day) => number): Bin[] => groups.map((x) => ({
    key: x[0].d, short: dm(x[0].d), label: size === 1 ? dm(x[0].d, { weekday: "short", day: "numeric", month: "short" }) : `${dm(x[0].d)} to ${dm(x[x.length - 1].d)}`,
    a: x.reduce((s, d) => s + Number(f(d)), 0), b: g ? x.reduce((s, d) => s + Number(g(d)), 0) : undefined,
  }));
  const per = size === 1 ? "Per day" : "Per week";
  const f = D.funnel;
  const steps = [
    { label: "Leads in", n: f.leads }, { label: "Called", n: Math.max(f.called, f.reached) }, { label: "Reached", n: f.reached },
    { label: "Qualified", n: f.qualified }, { label: "Proposal", n: f.proposal }, { label: "Client", n: f.client },
  ];
  const todo = [
    { n: k.pending_n, text: `payment${k.pending_n === 1 ? "" : "s"} to check, ${money(k.pending_sum)}`, href: "/payments" },
    { n: lc.idle ?? 0, text: `lead${lc.idle === 1 ? "" : "s"} idle, nobody on ${lc.idle === 1 ? "it" : "them"}`, href: "/leads?view=idle" },
    { n: lc.waiting ?? 0, text: "taken but not called yet", href: "/leads?view=waiting" },
    { n: lc.working ?? 0, text: "being worked on", href: "/leads?view=working" },
    { n: k.late, text: `call${k.late === 1 ? "" : "s"} more than 30 min late`, href: "/leads?view=late" },
  ].filter((t) => t.n > 0);
  const reps = D.reps;

  return (
    <Shell me={me} active="Dashboard" title="Dashboard"
      actions={<nav className="tabs lm-tabs lm-period" aria-label="Period">{PERIODS.map((p) => <Link key={p.d} href={`/dashboard?days=${p.d}`} className={days === p.d ? "on" : ""}>{p.label}</Link>)}</nav>}>
      <ChartTips /><AutoRefresh />
      {sp.err && <p className="lm-err lm-pad">{sp.err}</p>}
      {sp.ok && <p className="lm-ok lm-pad">Done.</p>}

      {todo.length > 0 && (
        <div className="lm-todo">
          {todo.map((t) => <Link key={t.href} href={t.href} className="lm-todo-i"><b>{n0(t.n)}</b><span>{t.text}</span><Icon name="back" size={14} /></Link>)}
        </div>
      )}

      <div className="stats lm-stats" style={{ ["--cols" as string]: "repeat(6, 1fr)" }}>
        <Link href="/payments?view=verified" className="stat stat-link"><div className="stat-k">Money received</div><div className="stat-v">{money(k.cash)}</div><Delta now={k.cash} prev={k.cash_prev} days={days} /></Link>
        <Link href="/clients" className="stat stat-link"><div className="stat-k">New clients</div><div className="stat-v">{n0(k.clients)}</div><Delta now={k.clients} prev={k.clients_prev} days={days} /></Link>
        <Link href="/leads?view=all" className="stat stat-link"><div className="stat-k">New leads</div><div className="stat-v">{n0(k.leads)}</div><Delta now={k.leads} prev={k.leads_prev} days={days} /></Link>
        <div className="stat"><div className="stat-k">Calls made</div><div className="stat-v">{n0(k.calls)}</div><div className="stat-d">{pct(k.reached, k.calls)} reached the person</div></div>
        <div className="stat"><div className="stat-k">Time to first call</div><div className="stat-v">{mins(k.first_call_min)}</div><div className="stat-d">middle value, all new leads</div></div>
        <Link href="/clients" className="stat stat-link"><div className="stat-k">Monthly revenue</div><div className="stat-v">{money(k.mrr)}</div><div className="stat-d">{n0(k.clients_live)} client{k.clients_live === 1 ? "" : "s"}{k.unpaid > 0 ? `, ${money(k.unpaid)} unpaid` : ""}</div></Link>
      </div>

      <div className="lm-dash">
        {days > 1 && (
          <>
            <section className="card">
              <div className="card-h"><div><b>Money received</b><div className="card-s">{per}, confirmed payments only, Rs</div></div></div>
              <Columns bins={bins((d) => d.cash)} a={{ label: "received", color: GREEN }} fmt={(n) => money(n)} />
            </section>
            <section className="card">
              <div className="card-h"><div><b>New leads</b><div className="card-s">{per}, all sources. Last one {k.last_lead ? ago(k.last_lead) : "never"}</div></div></div>
              <Columns bins={bins((d) => d.leads)} a={{ label: "leads", color: BLUE }} />
            </section>
          </>
        )}

        <section className="card">
          <div className="card-h"><div><b>From lead to client</b><div className="card-s">Leads that came in during this period. The % is how many made it from the step above.</div></div></div>
          <Funnel steps={steps} />
        </section>
        {days > 1 ? (
          <section className="card">
            <div className="card-h">
              <div><b>Calls by the team</b><div className="card-s">{per}, not counting AI calls</div></div>
              <div className="legend"><span><i style={{ background: BLUE }} />Reached</span><span><i style={{ background: ORANGE }} />No answer</span></div>
            </div>
            <Columns bins={bins((d) => d.reached, (d) => d.calls - d.reached)} a={{ label: "reached", color: BLUE }} b={{ label: "no answer", color: ORANGE }} />
          </section>
        ) : (
          <section className="card">
            <div className="card-h"><b>Leads by stage, right now</b></div>
            <HBars rows={STAGES.map((s) => ({ label: s.label, n: D.stages[s.id] ?? 0, href: `/leads?stage=${s.id}` }))} unit="leads" empty="No leads yet." />
          </section>
        )}

        <section className="card lm-span2">
          <div className="card-h"><div><b>Sales reps</b><div className="card-s">Tap a name for their own page. First call = middle time from acquiring a lead to calling it.</div></div><Link href="/team" className="link">Manage team</Link></div>
          <div className="lm-table-wrap">
            <table className="lm-table lm-num">
              <thead><tr><th>Rep</th><th>Calls today</th><th>Never called</th><th>Late</th><th>Open leads</th><th>Calls</th><th>Reached</th><th>First call</th><th>Clients</th><th>Money received</th></tr></thead>
              <tbody>
                {reps.map((r) => (
                  <tr key={r.id}>
                    <td><Link href={`/me?rep=${r.id}`}><b>{r.name}</b></Link>{r.role === "admin" && <span className="tag">admin</span>}{!r.active ? <span className="tag">off</span> : null}</td>
                    <td>{r.role === "rep" && r.target > 0 ? <span className="lm-target"><Meter value={r.calls_today} max={r.target} />{r.calls_today} / {r.target}</span> : r.calls_today}</td>
                    <td><Link href={`/leads?owner=${r.id}&stage=new`}>{r.uncalled}</Link></td>
                    <td className={r.late ? "lm-warn" : ""}><Link href={`/leads?owner=${r.id}&view=late`}>{r.late}</Link></td>
                    <td><Link href={`/leads?owner=${r.id}`}>{r.open}</Link></td>
                    <td>{n0(r.calls)}</td><td>{pct(r.reached, r.calls)}</td><td>{mins(r.first_call_min)}</td><td>{r.clients}</td><td><b>{money(r.cash)}</b></td>
                  </tr>
                ))}
                {!reps.length && <tr><td colSpan={10} className="muted">No sales rep yet. <Link href="/team" className="callcard-link">Add one</Link></td></tr>}
              </tbody>
            </table>
          </div>
          {reps.length > 1 && (
            <form action={bulkReassign} className="set-inline lm-mt">
              <span className="muted">Move all open leads from</span>
              <select name="from" className="lm-select">{reps.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              <span className="muted">to</span>
              <select name="to" className="lm-select" defaultValue={reps[1].id}>{reps.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="free">Free for everyone</option></select>
              <button className="btn btn-sec">Move</button>
            </form>
          )}
        </section>

        <section className="card lm-span2">
          <div className="card-h"><div><b>Where clients come from</b><div className="card-s">Leads that came in during this period, by source</div></div></div>
          <div className="lm-table-wrap">
            <table className="lm-table lm-num">
              <thead><tr><th>Source</th><th>Leads</th><th>Reached</th><th>Qualified</th><th>Clients</th><th>Lead to client</th><th>Money received</th></tr></thead>
              <tbody>{D.sources.map((s) => (
                <tr key={s.source}><td><b>{cap(s.source)}</b></td><td>{n0(s.leads)}</td><td>{pct(s.reached, s.leads)}</td><td>{pct(s.qualified, s.leads)}</td><td>{s.clients}</td><td>{pct(s.clients, s.leads)}</td><td><b>{money(s.cash)}</b></td></tr>))}
                {!D.sources.length && <tr><td colSpan={7} className="muted">No leads in this period.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        {D.ads.length > 0 && (
          <section className="card lm-span2">
            <div className="card-h"><div><b>Ads</b><div className="card-s">Which ad set brings buyers and which brings junk</div></div><Link href="/settings#ads" className="link">Name the ad sets</Link></div>
            <div className="lm-table-wrap">
              <table className="lm-table lm-num">
                <thead><tr><th>Ad set</th><th>Campaign</th><th>Leads</th><th>Junk</th><th>Qualified</th><th>Clients</th><th>Money received</th></tr></thead>
                <tbody>{D.ads.map((a, i) => (
                  <tr key={i}><td><b>{a.ad_set ? adNames[a.ad_set] ?? a.ad_set : "Not tagged"}</b></td><td>{a.campaign ? adNames[a.campaign] ?? a.campaign : "–"}</td><td>{n0(a.leads)}</td><td>{pct(a.junk, a.leads)}</td><td>{pct(a.qualified, a.leads)}</td><td>{a.clients}</td><td><b>{money(a.cash)}</b></td></tr>))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {days > 1 && (
          <section className="card">
            <div className="card-h"><div><b>Leads by stage, right now</b><div className="card-s">{n0(OPEN_STAGES.reduce((a, s) => a + (D.stages[s] ?? 0), 0))} open</div></div></div>
            <HBars rows={STAGES.map((s) => ({ label: s.label, n: D.stages[s.id] ?? 0, href: `/leads?stage=${s.id}` }))} unit="leads" empty="No leads yet." />
          </section>
        )}
        <section className="card">
          <div className="card-h"><div><b>Why leads were lost</b><div className="card-s">Closed in this period</div></div></div>
          <HBars rows={D.lost.map((l) => ({ label: l.reason, n: l.n }))} unit="leads" empty="Nothing lost in this period." />
        </section>
        <section className="card">
          <div className="card-h"><div><b>Industries</b><div className="card-s">Leads in this period</div></div></div>
          <HBars rows={D.industries.map((l) => ({ label: l.industry, n: l.leads, note: `${l.qualified} qualified, ${l.clients} client${l.clients === 1 ? "" : "s"}` }))} unit="leads" empty="No leads in this period." />
        </section>
        <section className="card">
          <div className="card-h"><div><b>Clients by plan</b><div className="card-s">Paying now{k.awaiting > 0 ? `, plus ${k.awaiting} waiting for payment` : ""}</div></div></div>
          <HBars rows={D.plans.map((p) => ({ label: p.plan, n: p.n, note: `${money(p.mrr)} a month` }))} unit="clients" empty="No clients yet." color={GREEN} />
        </section>
      </div>
    </Shell>
  );
}
