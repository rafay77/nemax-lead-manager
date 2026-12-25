import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell, StageTag } from "@/components/Shell";
import { Icon } from "@/components/Icon";
import { LogCall } from "@/components/LogCall";
import { LeadFields } from "@/components/LeadFields";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Acquire } from "@/components/Acquire";
import { releaseLead, addNote, addPayment, prepareClient, deleteLead, reassign, setStageForm, updateLead } from "@/app/actions";
import { PaymentFields } from "@/components/PaymentFields";
import { NoteList } from "@/components/Notes";
import { MeetingForm, type Meeting } from "@/components/MeetingForm";
import { MeetingRow } from "@/components/MeetingRow";
import { SubmitButton } from "@/components/SubmitButton";
import { handling, STAGES, when, ago, isLate, telHref, waHref, resultLabel, dateOnly, pkToday, verdict } from "@/lib/fmt";

export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; edit?: string; pay?: string }> }) {
  const me = await requireStaff();
  const { id } = await params;
  const { err, edit, pay } = await searchParams;
  const sb = await db();
  const { data: lead } = await sb.from("leads").select("*").eq("id", Number(id)).maybeSingle();
  if (!lead) notFound();
  const [{ data: acts }, { data: people }, { data: client }, { data: meets }, { data: noteRows }] = await Promise.all([
    sb.from("activities").select("*").eq("lead_id", lead.id).order("created_at", { ascending: false }).limit(100),
    me.role === "admin" ? sb.from("profiles").select("id,name,role,active") : sb.rpc("staff_names"),
    sb.from("clients").select("id,code,status,plan,monthly_fee,setup_fee").eq("lead_id", lead.id).maybeSingle(),
    sb.from("meetings").select("*").eq("lead_id", lead.id).neq("status", "cancelled").order("starts_at", { ascending: false }).limit(20),
    sb.from("activities").select("id,user_id,note,created_at").eq("lead_id", lead.id).eq("kind", "note").order("created_at", { ascending: false }).limit(100),
  ]);
  const team = (people ?? []) as { id: string; name: string; role: string; active?: boolean }[];
  const who = (uid: string | null) => team.find((p) => p.id === uid)?.name ?? (uid ? "Teammate" : "System");
  const mine = lead.owner_id === me.id, free = !lead.owner_id;
  const canWork = !free && (mine || me.role === "admin"); // the handler, or the admin helping on a lead that has one
  const h = handling(lead, mine ? "You" : who(lead.owner_id));
  const ai = verdict(lead.ai_verdict);
  const paid = !!client && client.status !== "awaiting_payment";
  const info: [string, string | null][] = [
    ["Phone", lead.phone], ["Email", lead.email], ["Business", lead.business_name], ["Industry", lead.industry], ["City", lead.city],
    ["Address", lead.address], ["Website", lead.website], ["Plan interest", lead.plan_interest], ["Source", lead.source],
    ...(me.role === "admin" ? [["Campaign", lead.campaign], ["Ad set", lead.ad_set], ["Ad", lead.ad]] as [string, string | null][] : []), ["Forms sent", lead.form_count > 1 ? String(lead.form_count) : null], ["Lead handler", free ? "Nobody yet" : who(lead.owner_id)], ["Added", `${dateOnly(lead.created_at)} (${ago(lead.created_at)})`],
    ["Calls", String(lead.calls_count)], ["Last result", resultLabel(lead.last_result)], ["Lost reason", lead.lost_reason],
  ];

  return (
    <Shell me={me} active="Leads" title={<span className="lm-ell">{lead.name || "Lead"}</span>}
      actions={<Link href="/leads" className="btn btn-sec btn-icon" title="Back"><Icon name="back" /></Link>}>
      {!edit && !pay && <AutoRefresh seconds={12} />}
      {err && <p className="lm-err lm-pad">{err}</p>}
      <div className="lm-two">
        <div className="lm-col">
          <section className="card">
            <div className="lm-lead-h">
              <div>
                <div className="lm-lead-n">{lead.business_name || lead.name}</div>
                <div className="muted">{[lead.business_name ? lead.name : null, lead.industry, lead.city].filter(Boolean).join(" · ")}</div>
              </div>
              <StageTag stage={lead.stage} />
            </div>
            <div className="tags">
              {h && <span className={`tag ${h.tone}`}>{h.text}</span>}
              {lead.next_action_at && <span className={`tag ${isLate(lead) ? "tag-warn" : ""}`}><Icon name="clock" size={11} /> Next call {when(lead.next_action_at)}</span>}
              {ai && <span className={`tag ${ai.tone}`}>AI call: {ai.label}</span>}
              {lead.ai_callback && <span className="tag tag-ai">Asked for a call: {lead.ai_callback}</span>}
              {client && canWork && <Link href={`/clients/${client.id}`} className={`tag ${client.status === "awaiting_payment" ? "tag-warn" : "tag-ok"}`}>{client.status === "awaiting_payment" ? "Waiting for payment" : `Client ${client.code}`}</Link>}
            </div>
            {free && lead.stage !== "won" && lead.stage !== "trash" && <Acquire leadId={lead.id} ret={`/leads/${lead.id}`} big />}
            {canWork && <div className="lm-callbar">
              <a href={telHref(lead.phone)} className="btn btn-pri lm-call"><Icon name="phone" /> Call {lead.phone}</a>
              <a href={waHref(lead.phone)} target="_blank" rel="noreferrer" className="btn btn-sec btn-icon" title="WhatsApp"><Icon name="wa" /></a>
            </div>}
            {lead.ai_summary && <div className="lm-sum"><div className="eyebrow">AI summary</div><p>{lead.ai_summary}</p>{lead.ai_recording?.startsWith("https://") && <a href={lead.ai_recording} target="_blank" rel="noreferrer" className="callcard-link">Play the AI call</a>}</div>}
            {lead.ai_transcript?.startsWith("https://") && <a href={lead.ai_transcript} target="_blank" rel="noreferrer" className="callcard-link">Read the AI call</a>}
            {lead.ai_details && <div className="lm-sum lm-sum-plain"><div className="eyebrow">From the AI call</div><p className="lm-pre">{lead.ai_details}</p></div>}
            {lead.form_answer && <div className="lm-sum lm-sum-plain"><div className="eyebrow">Form answer</div><p>{lead.form_answer}</p></div>}
          </section>

          <section className="card">
            <div className="card-h"><b>Business info</b>{!edit && (canWork || me.role === "admin") && <Link href={`/leads/${lead.id}?edit=1`} className="link"><Icon name="edit" size={14} /> Edit</Link>}</div>
            {edit && (canWork || me.role === "admin") ? (
              <form action={updateLead}>
                <input type="hidden" name="lead_id" value={lead.id} />
                <LeadFields lead={lead} />
                <div className="set-actions"><button className="btn btn-pri">Save</button><Link href={`/leads/${lead.id}`} className="btn btn-sec">Cancel</Link></div>
              </form>
            ) : (
              <dl className="lm-dl">
                {info.filter(([, v]) => v).map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
                {lead.notes && <div className="lm-dl-wide"><dt>Notes</dt><dd>{lead.notes}</dd></div>}
              </dl>
            )}
          </section>

          {canWork && <section className="card" id="pay">
            <div className="card-h"><div><b>{paid ? "Client" : "Make them a client"}</b>{!paid && <div className="card-s">Needs the payment screenshot or receipt. Contract and invoice can go out before that.</div>}</div></div>
            <div className="lm-convert">
              {client ? <Link href={`/clients/${client.id}`} className="btn btn-sec"><Icon name="brief" /> {paid ? "Open client" : "Contract and invoice"}</Link>
                : <form action={prepareClient}><input type="hidden" name="lead_id" value={lead.id} /><button className="btn btn-sec"><Icon name="doc" /> Contract and invoice</button></form>}
              {!paid && (
                <details open={!!pay}>
                  <summary className="btn btn-pri"><Icon name="cash" /> Add payment proof</summary>
                  <form action={addPayment} className="lm-mt">
                    <input type="hidden" name="lead_id" value={lead.id} />
                    <PaymentFields today={pkToday()} withPlan plan={client?.plan ?? lead.plan_interest} monthly={client?.monthly_fee} setup={client?.setup_fee} />
                    <div className="set-actions lm-mt"><SubmitButton busy="Uploading…">Save and make client</SubmitButton></div>
                  </form>
                </details>
              )}
            </div>
          </section>}

          {(canWork || free || me.role === "admin") && <section className="card">
            <div className="card-h"><b>Stage and lead handler</b></div>
            {(canWork || me.role === "admin") && <form action={setStageForm} className="set-inline">
              <input type="hidden" name="lead_id" value={lead.id} />
              <select name="stage" defaultValue={lead.stage} className="lm-select">{STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
              <button className="btn btn-sec">Move</button>
            </form>}
            {me.role === "admin" && (
              <form action={reassign} className="set-inline lm-mt">
                <input type="hidden" name="lead_id" value={lead.id} />
                <select name="owner_id" defaultValue={lead.owner_id ?? ""} className="lm-select">
                  <option value="">Nobody</option>
                  {team.filter((p) => p.role !== "pending" && p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <button className="btn btn-sec">Give to</button>
              </form>
            )}
            <div className="set-actions lm-mt">
              {lead.stage !== "won" && <form action={setStageForm}><input type="hidden" name="lead_id" value={lead.id} /><input type="hidden" name="stage" value={lead.stage === "trash" ? "new" : "trash"} /><button className="btn btn-sec">{lead.stage === "trash" ? "Take out of Trash" : "Move to Trash"}</button></form>}
              {canWork && !client && <form action={releaseLead}><input type="hidden" name="lead_id" value={lead.id} /><button className="btn btn-sec">Release for others</button></form>}
              {me.role === "admin" && (
                <form action={deleteLead}><input type="hidden" name="lead_id" value={lead.id} /><button className="link danger">Delete lead</button></form>
              )}
            </div>
          </section>}
        </div>

        <div className="lm-col">
          <section className="card"><div className="card-h"><b>Log a call</b></div>{canWork ? <LogCall leadId={lead.id} ret={`/leads/${lead.id}`} today={pkToday()} paid={paid} plan={lead.plan_interest} />
            : <p className="muted">{lead.stage === "trash" ? "This lead is in Trash. Take it out first." : free ? "Press Acquire to take charge. Calls, meetings and payment proof open then." : `${who(lead.owner_id)} is the lead handler. You can still add a note.`}</p>}</section>
          <section className="card" id="notes">
            <div className="card-h"><div><b>Notes</b><div className="card-s">Everyone on the team sees and adds these.</div></div></div>
            <form action={addNote} className="set-inline">
              <input type="hidden" name="lead_id" value={lead.id} />
              <input name="note" placeholder="Add a note" aria-label="Add a note" required maxLength={3000} />
              <button className="btn btn-sec">Add</button>
            </form>
            <NoteList notes={(noteRows ?? []).map((n) => ({ id: n.id, who: n.user_id ? who(n.user_id) : "From the lead sheet", admin: team.find((p) => p.id === n.user_id)?.role === "admin", at: when(n.created_at), note: n.note ?? "" }))} />
          </section>
          {canWork && <section className="card" id="meetings">
            <div className="card-h"><b>Meetings</b></div>
            <details>
              <summary className="btn btn-pri"><Icon name="cal" /> Schedule a meeting</summary>
              <MeetingForm leadId={lead.id} ret={`/leads/${lead.id}`} />
            </details>
            {((meets ?? []) as Meeting[]).map((m) => <MeetingRow key={m.id} m={m} ret={`/leads/${lead.id}`} />)}
          </section>}
          <section className="card">
            <div className="card-h"><b>History</b></div>
            <ol className="lm-tl">
              {(acts ?? []).filter((a) => a.kind !== "note").map((a) => (
                <li key={a.id} className={`k-${a.kind}`}>
                  <div className="row"><b>{a.kind === "call" ? `Call: ${resultLabel(a.result)}` : a.kind === "stage" ? "Stage changed" : a.kind === "assign" ? "Lead handler" : a.kind === "meeting" ? "Meeting" : a.kind === "payment" ? "Payment" : a.kind === "form" ? "Form" : a.kind === "ai_call" ? `AI call: ${verdict(a.result)?.label ?? "done"}` : "Created"}</b><span className="muted ml">{when(a.created_at)}</span></div>
                  {a.note && <p>{a.note.replace(/\nRecording: \S+/, "")}</p>}
                  <div className="muted">{who(a.user_id)}{a.next_action_at ? ` · next call ${when(a.next_action_at)}` : ""}</div>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </Shell>
  );
}
