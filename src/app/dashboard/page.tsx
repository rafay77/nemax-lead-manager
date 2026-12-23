import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { bulkReassign } from "@/app/actions";
import { STAGES, OPEN_STAGES, pkDayStart, money, isLate } from "@/lib/fmt";

export const metadata = { title: "Dashboard" };
const CONNECTED = ["interested", "demo_booked", "proposal_sent", "won", "not_interested", "not_qualified"];

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const me = await requireAdmin();
  const { err, ok } = await searchParams;
  const sb = await db();
  const today = pkDayStart();
  const month = new Date(new Date(today).getTime() - 29 * 864e5).toISOString();
  const [{ data: people }, { data: leads }, { data: acts }, { data: clients }] = await Promise.all([
    sb.from("profiles").select("id,name,role,active").in("role", ["rep", "admin"]).order("name"),
    sb.from("leads").select("id,owner_id,stage,next_action_at,calls_count,created_at,lost_reason,updated_at").limit(20000),
    sb.from("activities").select("user_id,result,created_at").eq("kind", "call").gte("created_at", month).limit(50000),
    sb.from("clients").select("monthly_fee,currency,status,created_at"),
  ]);
  const L = leads ?? [], A = acts ?? [];
  const isToday = (iso: string) => iso >= today;
  const newToday = L.filter((l) => isToday(l.created_at)).length;
  const callsToday = A.filter((a) => isToday(a.created_at));
  const wonMonth = A.filter((a) => a.result === "won").length;
  const mrr = (clients ?? []).filter((c) => ["active", "onboarding"].includes(c.status) && c.currency === "PKR").reduce((s, c) => s + Number(c.monthly_fee ?? 0), 0);
  const uncalled = L.filter((l) => l.stage === "new" && l.calls_count === 0);
  const late = L.filter((l) => isLate(l));
  const reps = (people ?? []).filter((p) => p.role === "rep" || L.some((l) => l.owner_id === p.id));
  const row = (uid: string | null) => {
    const mine = L.filter((l) => l.owner_id === uid);
    const ct = callsToday.filter((a) => a.user_id === uid);
    const cm = A.filter((a) => a.user_id === uid);
    return {
      open: mine.filter((l) => OPEN_STAGES.includes(l.stage)).length,
      uncalled: mine.filter((l) => l.stage === "new" && l.calls_count === 0).length,
      late: mine.filter((l) => isLate(l)).length,
      callsToday: ct.length,
      connectedToday: ct.filter((a) => CONNECTED.includes(a.result ?? "")).length,
      calls30: cm.length,
      won30: cm.filter((a) => a.result === "won").length,
      decided: mine.filter((l) => ["won", "lost", "not_qualified"].includes(l.stage) && l.updated_at >= month),
    };
  };
  const unowned = L.filter((l) => !l.owner_id && OPEN_STAGES.includes(l.stage)).length;
  const reasons = Object.entries(L.filter((l) => ["lost", "not_qualified"].includes(l.stage) && l.updated_at >= month)
    .reduce<Record<string, number>>((m, l) => { const k = l.lost_reason || "No reason given"; m[k] = (m[k] ?? 0) + 1; return m; }, {}))
    .sort((a, b) => b[1] - a[1]);
  const byStage = STAGES.map((s) => ({ ...s, n: L.filter((l) => l.stage === s.id).length }));
  const maxStage = Math.max(1, ...byStage.map((s) => s.n));

  return (
    <Shell me={me} active="Dashboard" title="Dashboard">
      {err && <p className="lm-err lm-pad">{err}</p>}
      {ok && <p className="lm-ok lm-pad">Done.</p>}
      <div className="stats lm-stats" style={{ ["--cols" as string]: "repeat(6, 1fr)" }}>
        <Link href="/leads?view=all" className="stat stat-link"><div className="stat-k">New leads today</div><div className="stat-v">{newToday}</div></Link>
        <Link href="/leads?stage=new" className="stat stat-link"><div className="stat-k">Never called</div><div className="stat-v">{uncalled.length}</div></Link>
        <Link href="/leads?view=late" className="stat stat-link"><div className="stat-k">Late calls (30 min+)</div><div className="stat-v" style={late.length ? { color: "var(--warn)" } : undefined}>{late.length}</div></Link>
        <div className="stat"><div className="stat-k">Calls today</div><div className="stat-v">{callsToday.length}</div></div>
        <div className="stat"><div className="stat-k">Closed, last 30 days</div><div className="stat-v">{wonMonth}</div></div>
        <Link href="/clients" className="stat stat-link"><div className="stat-k">Monthly revenue</div><div className="stat-v">{money(mrr)}</div></Link>
      </div>

      <div className="lm-dash">
        <section className="card lm-span2">
          <div className="card-h"><div><b>Reps</b><div className="card-s">Today, and the last 30 days. Late = a call more than 30 minutes overdue.</div></div><Link href="/team" className="link">Manage team</Link></div>
          <div className="lm-table-wrap">
            <table className="lm-table">
              <thead><tr><th>Rep</th><th>Open leads</th><th>Never called</th><th>Late</th><th>Calls today</th><th>Reached today</th><th>Calls 30 d</th><th>Closed 30 d</th><th>Close rate</th></tr></thead>
              <tbody>
                {reps.map((p) => { const r = row(p.id); return (
                  <tr key={p.id}>
                    <td><Link href={`/leads?owner=${p.id}`}><b>{p.name}</b></Link>{!p.active && <span className="tag">off</span>}</td>
                    <td>{r.open}</td><td>{r.uncalled}</td><td className={r.late ? "lm-warn" : ""}>{r.late}</td>
                    <td>{r.callsToday}</td><td>{r.connectedToday}</td><td>{r.calls30}</td><td>{r.won30}</td>
                    <td>{r.decided.length ? `${Math.round((r.decided.filter((l) => l.stage === "won").length / r.decided.length) * 100)}%` : "–"}</td>
                  </tr>); })}
                {unowned > 0 && <tr><td><Link href="/leads?owner=none"><b>Not given to anyone</b></Link></td><td>{unowned}</td><td colSpan={7} className="muted">Add a rep, then move these leads.</td></tr>}
              </tbody>
            </table>
          </div>
          {reps.length > 1 && (
            <form action={bulkReassign} className="set-inline lm-mt">
              <span className="muted">Move all open leads from</span>
              <select name="from" className="lm-select">{reps.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              <span className="muted">to</span>
              <select name="to" className="lm-select">{reps.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              <button className="btn btn-sec">Move</button>
            </form>
          )}
        </section>

        <section className="card">
          <div className="card-h"><b>Pipeline</b></div>
          <div className="lm-bars">
            {byStage.map((s) => (
              <Link key={s.id} href={`/leads?stage=${s.id}`} className="lm-bar">
                <span>{s.label}</span><i><em className={`st-${s.id}`} style={{ width: `${(s.n / maxStage) * 100}%` }} /></i><b>{s.n}</b>
              </Link>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-h"><div><b>Why leads were lost</b><div className="card-s">Last 30 days</div></div></div>
          {reasons.length ? (
            <div className="lm-bars">
              {reasons.map(([k, n]) => (<div key={k} className="lm-bar"><span>{k}</span><i><em style={{ width: `${(n / reasons[0][1]) * 100}%` }} /></i><b>{n}</b></div>))}
            </div>
          ) : <p className="muted">Nothing lost yet.</p>}
        </section>
      </div>
    </Shell>
  );
}
