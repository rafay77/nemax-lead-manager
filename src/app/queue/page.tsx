import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell, StageTag } from "@/components/Shell";
import { LogCall } from "@/components/LogCall";
import { Icon } from "@/components/Icon";
import { Notes } from "@/components/Notes";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Acquire } from "@/components/Acquire";
import { pkToday, verdict, ago, when, isLate, telHref, waHref, OPEN_STAGES, pkDayStart, resultLabel } from "@/lib/fmt";

export const metadata = { title: "Next call" };

export default async function Queue({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const me = await requireStaff();
  const { err } = await searchParams;
  const sb = await db();
  const now = new Date().toISOString();
  const [{ data: due }, { data: free, count: freeCount }, { count: later }, { count: callsToday }] = await Promise.all([
    sb.from("leads").select("*").eq("owner_id", me.id).in("stage", OPEN_STAGES).lte("next_action_at", now).order("next_action_at").limit(200),
    sb.from("leads").select("*", { count: "exact" }).is("owner_id", null).in("stage", OPEN_STAGES).order("created_at", { ascending: false }).limit(200),
    sb.from("leads").select("id", { count: "exact", head: true }).eq("owner_id", me.id).in("stage", OPEN_STAGES).gt("next_action_at", now).lt("next_action_at", pkDayStart(1)),
    sb.from("activities").select("id", { count: "exact", head: true }).eq("user_id", me.id).eq("kind", "call").gte("created_at", pkDayStart()),
  ]);
  // Order: the lead I just acquired, then whoever just finished an AI call (easiest to reach now), then my own calls, then free leads.
  const taken = (l: { owner_id: string | null; handler_called: boolean; assigned_at: string | null }) =>
    l.owner_id && !l.handler_called && l.assigned_at && Date.parse(l.assigned_at) > Date.parse(now) - 3600_000 ? Date.parse(l.assigned_at) : 0;
  const fresh = (l: { ai_called_at: string | null; last_contact_at: string | null }) => {
    const t = l.ai_called_at ? Date.parse(l.ai_called_at) : 0;
    return t > Date.parse(now) - 3 * 3600_000 && !(l.last_contact_at && Date.parse(l.last_contact_at) > t) ? t : 0;
  };
  const list = [...(due ?? []), ...(free ?? [])].sort((a, b) => taken(b) - taken(a) || fresh(b) - fresh(a) || (a.owner_id ? 0 : 1) - (b.owner_id ? 0 : 1) || (a.calls_count === 0 ? 0 : 1) - (b.calls_count === 0 ? 0 : 1) || (a.next_action_at ?? "").localeCompare(b.next_action_at ?? ""));
  const lead = list[0];
  const rest = list.slice(1, 8);
  const mine = lead?.owner_id === me.id;
  const { data: acts } = lead
    ? await sb.from("activities").select("kind,result,note,created_at").eq("lead_id", lead.id).order("created_at", { ascending: false }).limit(5)
    : { data: [] };

  return (
    <Shell me={me} active="Next call" title="Next call">
      <div className="stats lm-stats" style={{ ["--cols" as string]: "repeat(3, 1fr)" }}>
        <div className="stat"><div className="stat-k">My calls now</div><div className="stat-v">{due?.length ?? 0}</div></div>
        <Link href="/leads?view=idle" className="stat stat-link"><div className="stat-k">Free leads</div><div className="stat-v">{freeCount ?? 0}</div></Link>
        <div className="stat"><div className="stat-k">Calls made today</div><div className="stat-v">{callsToday ?? 0}</div></div>
      </div>
      <AutoRefresh seconds={12} />
      {err && <p className="lm-err lm-pad">{err}</p>}
      {!lead ? (
        <div className="card lm-empty">
          <b>Nothing to call right now.</b>
          <p className="muted">{later ? `${later} more calls are due later today.` : "New leads show up here by themselves. Keep this page open."}</p>
          <Link href="/leads/new" className="btn btn-sec"><Icon name="plus" /> Add a lead</Link>
        </div>
      ) : (
        <div className="lm-queue">
          <section className="card lm-lead">
            <div className="lm-lead-h">
              <div>
                <div className="lm-lead-n">{lead.name || "No name"}</div>
                <div className="muted">{[lead.business_name, lead.industry, lead.city].filter(Boolean).join(" · ")}</div>
              </div>
              <StageTag stage={lead.stage} />
            </div>
            <div className="tags">
              {lead.calls_count === 0 ? <span className="tag tag-ai">New lead, {ago(lead.created_at)}</span> : <span className="tag">Call {lead.calls_count + 1}</span>}
              {!mine && <span className="tag tag-warn">Free, nobody is on it</span>}
              {mine && isLate(lead) && <span className="tag tag-warn">Late: due {when(lead.next_action_at)}</span>}
              {verdict(lead.ai_verdict) && <span className={`tag ${verdict(lead.ai_verdict)!.tone}`}>AI call: {verdict(lead.ai_verdict)!.label}</span>}
              {lead.ai_callback && <span className="tag tag-ai">Asked for a call: {lead.ai_callback}</span>}
              {lead.form_count > 1 && <span className="tag">Sent {lead.form_count} forms</span>}
              {lead.source && <span className="tag">{lead.source}</span>}
            </div>
            {!mine && <Acquire leadId={lead.id} ret="/queue" big />}
            <div className="lm-callbar">
              {mine && <><a href={telHref(lead.phone)} className="btn btn-pri lm-call"><Icon name="phone" /> Call {lead.phone}</a>
              <a href={waHref(lead.phone)} target="_blank" rel="noreferrer" className="btn btn-sec btn-icon" title="WhatsApp"><Icon name="wa" /></a></>}
              <Link href={`/leads/${lead.id}`} className="btn btn-sec btn-icon" title="Open lead"><Icon name="edit" /></Link>
            </div>
            {lead.ai_summary && (<div className="lm-sum"><div className="eyebrow">AI summary</div><p>{lead.ai_summary}</p></div>)}
            {lead.ai_details && (<div className="lm-sum lm-sum-plain"><div className="eyebrow">From the AI call</div><p className="lm-pre">{lead.ai_details}</p></div>)}
            {lead.form_answer && (<div className="lm-sum lm-sum-plain"><div className="eyebrow">Form answer</div><p>{lead.form_answer}</p></div>)}
            {acts && acts.filter((a) => a.kind === "call" || a.kind === "note").length > 0 && (
              <div className="lm-sum lm-sum-plain">
                <div className="eyebrow">Earlier</div>
                {acts.filter((a) => a.kind === "call" || a.kind === "note").map((a, i) => (
                  <p key={i} className="lm-hist"><b>{a.kind === "call" ? resultLabel(a.result) : "Note"}</b> · {when(a.created_at)}{a.note ? `: ${a.note}` : ""}</p>
                ))}
              </div>
            )}
            <Notes key={`n${lead.id}-${lead.note_count}`} leadId={lead.id} title={lead.business_name || lead.name} count={lead.note_count} last={lead.last_note} />
          </section>
          <section className="card">
            {mine ? <LogCall key={`${lead.id}-${lead.calls_count}`} leadId={lead.id} ret="/queue" today={pkToday()} plan={lead.plan_interest} />
              : <p className="muted">Press Acquire to take charge. The call button and the call result open then, and the admin sees you are on it.</p>}
          </section>
          {rest.length > 0 && (
            <section className="lm-upnext">
              <div className="eyebrow">Up next</div>
              {rest.map((l) => (
                <Link key={l.id} href={`/leads/${l.id}`} className="rowcard">
                  <div className="rowcard-b">
                    <div className="row"><b>{l.name}</b><span className="muted">{!l.owner_id ? "Free" : l.calls_count === 0 ? "Not called yet" : when(l.next_action_at)}</span></div>
                    <div className="muted">{[l.business_name, l.city].filter(Boolean).join(" · ")}</div>
                  </div>
                </Link>
              ))}
            </section>
          )}
        </div>
      )}
    </Shell>
  );
}
