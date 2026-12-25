import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { Icon } from "@/components/Icon";
import { CLIENT_STATUS, SETUP_STEPS, dateOnly, money } from "@/lib/fmt";

export const metadata = { title: "Active clients" };

type C = {
  id: number; code: string; business_name: string; contact_name: string | null; city: string | null; plan: string | null; monthly_fee: number | null; currency: string; status: string; rep: string | null;
  next_due: string | null; overdue: boolean | null; due_soon: boolean | null; last_paid: string | null; paid_total: number; to_check: boolean; signed: boolean; live_on: string | null; service_number: string | null; setup: Record<string, string>;
};
type D = { running: number; setup: number; live: number; paused: number; left: number; overdue: number; overdue_rs: number; due: number; due_rs: number; mrr: number; found: number; plans: { plan: string; n: number }[]; rows: C[] };

export default async function Accounts({ searchParams }: { searchParams: Promise<{ view?: string; q?: string }> }) {
  const me = await requireAdmin();
  const { view = "all", q = "" } = await searchParams;
  const sb = await db();
  const { data, error } = await sb.rpc("admin_clients", { p_view: view, p_q: q.replace(/[%_\\]/g, " ").trim() });
  if (error || !data) return <Shell me={me} active="Active clients" title="Active clients"><p className="lm-err">The clients did not load: {error?.message}</p></Shell>;
  const d = data as D;
  const views = [["all", "All active", d.running], ["setup", "Setting up", d.setup], ["live", "Live", d.live], ["overdue", "Payment late", d.overdue], ["due", "Due in 7 days", d.due], ["paused", "Paused", d.paused], ["left", "Left", d.left]] as const;
  return (
    <Shell me={me} active="Active clients" title="Active clients" actions={<Link href="/clients/new" className="btn btn-pri"><Icon name="plus" /> Add client</Link>}>
      <div className="stats lm-stats" style={{ ["--cols" as string]: "repeat(5, 1fr)" }}>
        <div className="stat"><div className="stat-k">Active clients</div><div className="stat-v">{d.running}</div><div className="stat-d">{d.live} live, {d.setup} setting up</div></div>
        <div className="stat"><div className="stat-k">Monthly revenue</div><div className="stat-v">{money(d.mrr)}</div><div className="stat-d">{d.plans.map((p) => `${p.n} ${p.plan}`).join(", ") || "No plans yet"}</div></div>
        <div className="stat"><div className="stat-k">Due in 7 days</div><div className="stat-v">{money(d.due_rs)}</div><div className="stat-d">{d.due} clients</div></div>
        <div className="stat"><div className="stat-k">Payment late</div><div className={`stat-v ${d.overdue ? "lm-warn" : ""}`}>{money(d.overdue_rs)}</div><div className="stat-d">{d.overdue} clients</div></div>
        <div className="stat"><div className="stat-k">Paused or left</div><div className="stat-v">{d.paused + d.left}</div><div className="stat-d">{d.paused} paused, {d.left} left</div></div>
      </div>
      <form className="lm-filters" action="/accounts">
        <div className="search"><Icon name="search" /><input name="q" defaultValue={q} placeholder="Business, person, phone, client ID" /></div>
        {view !== "all" && <input type="hidden" name="view" value={view} />}
        <button className="btn btn-sec">Search</button>
      </form>
      <div className="tabs lm-tabs">{views.map(([id, label, n]) => <Link key={id} href={`/accounts?${new URLSearchParams({ view: id, ...(q ? { q } : {}) })}`} className={view === id ? "on" : ""}>{label} {n}</Link>)}</div>
      <section className="card">
        <div className="lm-table-wrap">
          <table className="lm-table">
            <thead><tr><th>Client</th><th>Plan</th><th>Status</th><th>Setup</th><th>Next payment</th><th>Paid so far</th><th>Their AI number</th><th>Closed by</th></tr></thead>
            <tbody>
              {d.rows.map((c) => {
                const done = SETUP_STEPS.filter((s) => c.setup?.[s.id]).length + (c.signed ? 1 : 0), all = SETUP_STEPS.length + 1;
                return (
                  <tr key={c.id}>
                    <td><Link href={`/clients/${c.id}`} className="callcard-link"><b>{c.business_name}</b></Link><div className="muted">{[c.code, c.contact_name, c.city].filter(Boolean).join(" · ")}</div></td>
                    <td>{c.plan ?? "–"}<div className="muted">{c.monthly_fee ? `${money(c.monthly_fee, c.currency)}/mo` : "No fee set"}</div></td>
                    <td><span className={`tag lm-tag0 ${CLIENT_STATUS[c.status]?.tone ?? ""}`}>{CLIENT_STATUS[c.status]?.label ?? c.status}</span>{c.live_on && <div className="muted">Live {dateOnly(c.live_on)}</div>}</td>
                    <td><div className="lm-prog" role="img" aria-label={`${done} of ${all} steps done`}><i style={{ width: `${(done / all) * 100}%` }} /></div><div className="muted">{done} of {all}</div></td>
                    <td>{c.next_due ? <span className={c.overdue ? "lm-warn" : ""}>{dateOnly(c.next_due)}{c.overdue ? ", late" : ""}</span> : "–"}{c.to_check && <div><Link href="/payments" className="callcard-link">Payment to check</Link></div>}</td>
                    <td><b>{money(c.paid_total, c.currency)}</b>{c.last_paid && <div className="muted">Last {dateOnly(c.last_paid)}</div>}</td>
                    <td>{c.service_number ?? "–"}</td><td>{c.rep ?? "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!d.rows.length && <p className="muted">No clients here.</p>}
        {d.found > d.rows.length && <p className="muted">Showing {d.rows.length} of {d.found}. Search to find the rest.</p>}
      </section>
    </Shell>
  );
}
