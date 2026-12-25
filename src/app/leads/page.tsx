import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell, StageTag } from "@/components/Shell";
import { Icon } from "@/components/Icon";
import { Notes } from "@/components/Notes";
import { AutoRefresh } from "@/components/AutoRefresh";
import { verdict, STAGES, OPEN_STAGES, when, ago, isLate, isDue } from "@/lib/fmt";

export const metadata = { title: "Leads" };

const VIEWS = [
  { id: "open", label: "Open" },
  { id: "due", label: "Due now" },
  { id: "late", label: "Late" },
  { id: "all", label: "All" },
];

export default async function Leads({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireStaff();
  const sp = await searchParams;
  const view = sp.view ?? "open";
  const sb = await db();
  let q = sb.from("leads").select("id,name,phone,business_name,city,industry,stage,next_action_at,calls_count,created_at,owner_id,last_result,source,ai_verdict,note_count,last_note").limit(500);
  if (sp.stage) q = q.eq("stage", sp.stage);
  else if (view !== "all") q = q.in("stage", OPEN_STAGES);
  if (view === "due" || view === "late") q = q.lte("next_action_at", new Date(Date.now() - (view === "late" ? 30 * 60000 : 0)).toISOString());
  if (sp.owner) q = sp.owner === "none" ? q.is("owner_id", null) : q.eq("owner_id", sp.owner);
  if (sp.q) {
    const t = sp.q.replace(/[,()%]/g, " ").trim();
    q = q.or(`name.ilike.%${t}%,business_name.ilike.%${t}%,phone.ilike.%${t}%,city.ilike.%${t}%`);
  }
  q = view === "all" || sp.stage ? q.order("created_at", { ascending: false }) : q.order("next_action_at", { ascending: true, nullsFirst: false });
  const [{ data: leads }, { data: people }, { data: calling }] = await Promise.all([q, sb.from("profiles").select("id,name").in("role", ["rep", "admin"]),
    me.role === "admin" ? sb.rpc("on_ai_call_now") : Promise.resolve({ data: [] })]);
  const onCall = (calling ?? []) as { name: string; business: string | null; at: string; tries: number }[];
  const name = (id: string | null) => people?.find((p) => p.id === id)?.name ?? "Nobody";
  const link = (patch: Record<string, string | undefined>) => {
    const all: Record<string, string | undefined> = { ...sp, ...patch, err: undefined };
    const p = new URLSearchParams(Object.entries(all).filter((e): e is [string, string] => !!e[1]));
    return `/leads?${p}`;
  };

  return (
    <Shell me={me} active="Leads" title={me.role === "admin" ? "Leads" : "My leads"} actions={<Link href="/leads/new" className="btn btn-pri"><Icon name="plus" /> Add lead</Link>}>
      <AutoRefresh />
      <form className="lm-filters" action="/leads">
        <div className="search"><Icon name="search" /><input name="q" defaultValue={sp.q} placeholder="Name, business, phone, city" /></div>
        {sp.view && <input type="hidden" name="view" value={sp.view} />}
        <select name="stage" defaultValue={sp.stage ?? ""} className="lm-select">
          <option value="">Any stage</option>
          {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        {me.role === "admin" && (
          <select name="owner" defaultValue={sp.owner ?? ""} className="lm-select">
            <option value="">All reps</option>
            <option value="none">Not given to anyone</option>
            {people?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <button className="btn btn-sec">Filter</button>
      </form>
      <div className="tabs lm-tabs">
        {VIEWS.map((v) => <Link key={v.id} href={link({ view: v.id === "open" ? undefined : v.id, stage: undefined })} className={view === v.id && !sp.stage ? "on" : ""}>{v.label}</Link>)}
        <span className="muted lm-count">{leads?.length ?? 0}{(leads?.length ?? 0) >= 500 ? "+" : ""} leads</span>
      </div>
      {onCall.length > 0 && (
        <details className="card lm-oncall">
          <summary><b>{onCall.length} new {onCall.length === 1 ? "lead is" : "leads are"} on the AI call now</b><span className="muted"> They show up here when the call is done.</span></summary>
          {onCall.map((c, i) => <div key={i} className="muted">{[c.name, c.business].filter(Boolean).join(", ")}, form sent {ago(c.at)}{c.tries ? `, not reached ${c.tries} ${c.tries === 1 ? "time" : "times"} yet` : ""}</div>)}
        </details>
      )}
      <div className="lm-list">
        {(leads ?? []).map((l) => (
          <div key={l.id} className="lm-cardw">
          <Link href={`/leads/${l.id}`} className="rowcard lm-row">
            <div className="rowcard-b">
              <div className="row">
                <b className="lm-ell">{l.name || "No name"}</b>
                <StageTag stage={l.stage} />
              </div>
              <div className="muted lm-ell">{[l.business_name, l.industry, l.city].filter(Boolean).join(" · ") || l.phone}</div>
              <div className="tags">
                {l.calls_count === 0 && OPEN_STAGES.includes(l.stage) ? <span className="tag tag-ai">New, {ago(l.created_at)}</span>
                  : l.next_action_at ? <span className={`tag ${isLate(l) ? "tag-warn" : isDue(l) ? "tag-ai" : ""}`}><Icon name="clock" size={11} /> {when(l.next_action_at)}</span> : null}
                {me.role === "admin" && <span className="tag">{name(l.owner_id)}</span>}
                {verdict(l.ai_verdict) && <span className={`tag ${verdict(l.ai_verdict)!.tone}`}>AI: {verdict(l.ai_verdict)!.label}</span>}
                {l.source && <span className="tag">{l.source}</span>}
              </div>
            </div>
          </Link>
          <Notes key={`${l.id}-${l.note_count}`} leadId={l.id} title={l.business_name || l.name} count={l.note_count} last={l.last_note} />
          </div>
        ))}
        {!leads?.length && <div className="empty">No leads here.</div>}
      </div>
    </Shell>
  );
}
