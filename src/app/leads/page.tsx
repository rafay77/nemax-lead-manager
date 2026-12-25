import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell, StageTag } from "@/components/Shell";
import { Icon } from "@/components/Icon";
import { Notes } from "@/components/Notes";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Acquire } from "@/components/Acquire";
import { verdict, handling, STAGES, OPEN_STAGES, when, ago, isLate, isDue } from "@/lib/fmt";

export const metadata = { title: "Leads" };

const VIEWS = [
  { id: "all", label: "All" },
  { id: "open", label: "Open" },
  { id: "idle", label: "Idle" },
  { id: "waiting", label: "Taken, not called" },
  { id: "working", label: "Being worked on" },
  { id: "mine", label: "Mine" },
  { id: "late", label: "Late" },
  { id: "trash", label: "Trash" },
];

export default async function Leads({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireStaff();
  const sp = await searchParams;
  const view = VIEWS.some((v) => v.id === sp.view) ? sp.view! : "all";
  const sb = await db();
  let q = sb.from("leads").select("id,name,phone,business_name,city,industry,stage,next_action_at,calls_count,created_at,owner_id,last_result,source,ai_verdict,note_count,last_note,assigned_at,last_contact_at,handler_called", { count: "exact" }).limit(500);
  if (sp.stage) q = q.eq("stage", sp.stage);
  else if (view === "all") q = q.neq("stage", "trash");
  else if (view === "trash") q = q.eq("stage", "trash");
  else q = q.in("stage", OPEN_STAGES);
  if (view === "late") q = q.lte("next_action_at", new Date(Date.now() - 30 * 60000).toISOString());
  if (view === "idle") q = q.is("owner_id", null);
  if (view === "mine") q = q.eq("owner_id", me.id);
  if (view === "waiting" || view === "working") q = q.not("owner_id", "is", null).eq("handler_called", view === "working");
  if (sp.owner) q = sp.owner === "none" ? q.is("owner_id", null) : q.eq("owner_id", sp.owner);
  if (sp.q) {
    const t = sp.q.replace(/[,()%]/g, " ").trim();
    q = q.or(`name.ilike.%${t}%,business_name.ilike.%${t}%,phone.ilike.%${t}%,city.ilike.%${t}%`);
  }
  q = view === "all" || view === "idle" || view === "trash" || sp.stage ? q.order("created_at", { ascending: false }) : q.order("next_action_at", { ascending: true, nullsFirst: false });
  const [{ data: leads, count }, { data: people }, { data: calling }, { data: counts }] = await Promise.all([q, sb.rpc("staff_names"), sb.rpc("on_ai_call_now"), sb.rpc("lead_counts")]);
  const team = (people ?? []) as { id: string; name: string }[], n = (counts ?? {}) as Record<string, number>;
  const onCall = (calling ?? []) as { name: string; business: string | null; at: string; tries: number }[];
  const name = (id: string | null) => team.find((p) => p.id === id)?.name ?? "Someone";
  const link = (patch: Record<string, string | undefined>) => {
    const all: Record<string, string | undefined> = { ...sp, ...patch, err: undefined };
    const p = new URLSearchParams(Object.entries(all).filter((e): e is [string, string] => !!e[1]));
    return `/leads?${p}`;
  };

  return (
    <Shell me={me} active="Leads" title="Leads" actions={<Link href="/leads/new" className="btn btn-pri"><Icon name="plus" /> Add lead</Link>}>
      <AutoRefresh seconds={12} />
      {sp.err && <p className="lm-err lm-pad">{sp.err}</p>}
      <form className="lm-filters" action="/leads">
        <div className="search"><Icon name="search" /><input name="q" defaultValue={sp.q} placeholder="Name, business, phone, city" /></div>
        {sp.view && <input type="hidden" name="view" value={sp.view} />}
        <select name="stage" defaultValue={sp.stage ?? ""} className="lm-select">
          <option value="">Any stage</option>
          {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <select name="owner" defaultValue={sp.owner ?? ""} className="lm-select" aria-label="Lead handler">
          <option value="">Any lead handler</option>
          <option value="none">Nobody yet</option>
          {team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button className="btn btn-sec">Filter</button>
      </form>
      <div className="tabs lm-tabs">
        {VIEWS.map((v) => <Link key={v.id} href={link({ view: v.id === "all" ? undefined : v.id, stage: undefined, owner: undefined })} className={view === v.id && !sp.stage ? "on" : ""}>{v.label}{n[v.id] != null && <span className="lm-tabn">{n[v.id]}</span>}</Link>)}
        <span className="muted lm-count">{(count ?? 0) > 500 ? `Newest 500 of ${count}` : `${count ?? 0} shown`}</span>
      </div>
      {onCall.length > 0 && (
        <details className="card lm-oncall">
          <summary><b>{onCall.length} new {onCall.length === 1 ? "lead is" : "leads are"} on the AI call now</b><span className="muted"> They show up here when the call is done.</span></summary>
          {onCall.map((c, i) => <div key={i} className="muted">{[c.name, c.business].filter(Boolean).join(", ")}, form sent {ago(c.at)}{c.tries ? `, not reached ${c.tries} ${c.tries === 1 ? "time" : "times"} yet` : ""}</div>)}
        </details>
      )}
      <div className="lm-list">
        {(leads ?? []).map((l) => {
          const h = handling(l, l.owner_id === me.id ? "You" : name(l.owner_id));
          const free = !l.owner_id && l.stage !== "won" && l.stage !== "trash";
          return (
          <div key={l.id} className={`lm-cardw ${free ? "lm-free" : ""}`}>
          <Link href={`/leads/${l.id}`} className="rowcard lm-row">
            <div className="rowcard-b">
              <div className="row">
                <b className="lm-ell">{l.name || "No name"}</b>
                <StageTag stage={l.stage} />
              </div>
              <div className="muted lm-ell">{[l.business_name, l.industry, l.city].filter(Boolean).join(" · ") || l.phone}</div>
              <div className="tags">
                {free && OPEN_STAGES.includes(l.stage) && !l.calls_count ? null : l.calls_count === 0 && OPEN_STAGES.includes(l.stage) ? <span className="tag tag-ai">New, {ago(l.created_at)}</span>
                  : l.next_action_at ? <span className={`tag ${isLate(l) ? "tag-warn" : isDue(l) ? "tag-ai" : ""}`}><Icon name="clock" size={11} /> {when(l.next_action_at)}</span> : null}
                {h && <span className={`tag ${h.tone}`}>{h.text}</span>}
                {verdict(l.ai_verdict) && <span className={`tag ${verdict(l.ai_verdict)!.tone}`}>AI: {verdict(l.ai_verdict)!.label}</span>}
                {l.source && <span className="tag">{l.source}</span>}
              </div>
            </div>
          </Link>
          <Notes key={`${l.id}-${l.note_count}`} leadId={l.id} title={l.business_name || l.name} count={l.note_count} last={l.last_note} />
          {free && <Acquire leadId={l.id} ret={link({})} />}
          </div>
          );
        })}
        {!leads?.length && <div className="empty">No leads here.</div>}
      </div>
    </Shell>
  );
}
