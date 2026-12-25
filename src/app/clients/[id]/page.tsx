import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { Icon } from "@/components/Icon";
import { ClientFields } from "@/components/ClientFields";
import { PaymentFields } from "@/components/PaymentFields";
import { SubmitButton } from "@/components/SubmitButton";
import { addPayment, createContract, createInvoice, saveClient, saveService } from "@/app/actions";
import { money, dateOnly, pkToday, CLIENT_STATUS, PAY_STATUS, SETUP_STEPS } from "@/lib/fmt";

const ST: Record<string, string> = { draft: "", sent: "tag-ai", signed: "tag-ok", paid: "tag-ok", cancelled: "", void: "" };

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; edit?: string; ok?: string }> }) {
  const me = await requireStaff();
  const { id } = await params;
  const { err, edit, ok } = await searchParams;
  const sb = await db();
  const { data: c } = await sb.from("clients").select("*").eq("id", Number(id)).maybeSingle();
  if (!c) notFound();
  const [{ data: contracts }, { data: invoices }, { data: tpls }, { data: pays }] = await Promise.all([
    sb.from("contracts").select("id,number,title,status,created_at,signed_at").eq("client_id", c.id).order("created_at", { ascending: false }),
    sb.from("invoices").select("id,number,issue_date,due_date,total,currency,status").eq("client_id", c.id).order("created_at", { ascending: false }),
    sb.from("templates").select("id,name,is_default").eq("kind", "contract").order("is_default", { ascending: false }),
    sb.from("payments").select("id,amount,currency,method,paid_on,status,reject_reason,proof_path").eq("client_id", c.id).order("created_at", { ascending: false }),
  ]);
  const waiting = c.status === "awaiting_payment";
  const open = (invoices ?? []).filter((i) => ["draft", "sent"].includes(i.status)).map((i) => ({ id: i.id, number: i.number, total: Number(i.total) }));
  const info: [string, string | null][] = [
    ["Client ID", c.code], ["Contact", [c.contact_name, c.contact_title].filter(Boolean).join(", ")], ["Phone", c.phone], ["Email", c.email],
    ["Address", [c.address, c.city].filter(Boolean).join(", ")], ["Industry", c.industry], ["NTN", c.ntn], ["Plan", c.plan],
    ["Monthly fee", money(c.monthly_fee, c.currency)], ["Setup fee", money(c.setup_fee, c.currency)], ["Start date", dateOnly(c.start_date)], ["Status", CLIENT_STATUS[c.status]?.label ?? c.status],
    ["Next payment", dateOnly(c.next_due)], ["Live since", dateOnly(c.live_on)], ["Their AI number", c.service_number],
  ];
  return (
    <Shell me={me} active={me.role === "admin" ? "Active clients" : "Leads"} title={<span className="lm-ell">{c.business_name}</span>}
      actions={<Link href={me.role !== "admin" ? (c.lead_id ? `/leads/${c.lead_id}` : "/leads") : waiting ? "/clients" : "/accounts"} className="btn btn-sec btn-icon" title="Back"><Icon name="back" /></Link>}>
      {err && <p className="lm-err lm-pad">{err}</p>}
      {ok && <p className="lm-ok lm-pad">{ok === "saved" ? "Saved." : ok === "client" ? "Payment proof added. They are a client now." : "Payment added."}{me.role === "rep" && ok !== "saved" ? " The admin will confirm the money." : ""}</p>}
      <div className="lm-two">
        <div className="lm-col">
          <section className="card">
            <div className="card-h"><b>Business info</b>{!edit && <Link href={`/clients/${c.id}?edit=1`} className="link"><Icon name="edit" size={14} /> Edit</Link>}</div>
            {edit ? (
              <form action={saveClient}>
                <input type="hidden" name="client_id" value={c.id} />
                <ClientFields c={c} />
                <div className="set-actions"><button className="btn btn-pri">Save</button><Link href={`/clients/${c.id}`} className="btn btn-sec">Cancel</Link></div>
              </form>
            ) : (
              <dl className="lm-dl">
                {info.filter(([, v]) => v).map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
                {c.notes && <div className="lm-dl-wide"><dt>Notes</dt><dd>{c.notes}</dd></div>}
                {c.lead_id && <div><dt>Lead</dt><dd><Link href={`/leads/${c.lead_id}`} className="callcard-link">Open lead</Link></dd></div>}
              </dl>
            )}
          </section>
          {me.role === "admin" && !waiting && (
            <section className="card" id="service">
              <div className="card-h"><div><b>Setup and billing</b><div className="card-s">Ticking Live makes the client active.</div></div></div>
              <form action={saveService} className="lm-form">
                <input type="hidden" name="client_id" value={c.id} />
                <div className="lm-steps">
                  <label className="lm-check"><input type="checkbox" checked={!!contracts?.some((k) => k.status === "signed")} disabled readOnly /> Contract signed <span className="muted">(from Contracts)</span></label>
                  {SETUP_STEPS.map((x) => <label key={x.id} className="lm-check"><input type="checkbox" name={`step_${x.id}`} defaultChecked={!!c.setup?.[x.id]} /> {x.label}{c.setup?.[x.id] && <span className="muted">{dateOnly(c.setup[x.id])}</span>}</label>)}
                </div>
                <div className="lm-grid2">
                  <label className="lm-field"><span>Their AI number</span><input name="service_number" maxLength={40} defaultValue={c.service_number ?? ""} /></label>
                  <label className="lm-field"><span>Live since</span><input type="date" name="live_on" defaultValue={c.live_on ?? ""} /></label>
                  <label className="lm-field"><span>Next payment due</span><input type="date" name="next_due" defaultValue={c.next_due ?? ""} /></label>
                </div>
                <div className="set-actions"><SubmitButton>Save</SubmitButton></div>
              </form>
            </section>
          )}
        </div>
        <div className="lm-col">
          <section className={`card ${waiting ? "lm-need" : ""}`} id="pay">
            <div className="card-h"><div><b>Payments</b>{waiting && <div className="card-s">Not a client yet. Add the payment screenshot or receipt to make them one.</div>}</div></div>
            <details open={waiting && !edit}>
              <summary className="btn btn-pri"><Icon name="cash" /> Add payment proof</summary>
              <form action={addPayment} className="lm-mt">
                <input type="hidden" name="client_id" value={c.id} />
                <PaymentFields today={pkToday()} withPlan={waiting && !(c.plan && c.monthly_fee)} plan={c.plan} monthly={c.monthly_fee} setup={c.setup_fee} invoices={open} />
                <div className="set-actions lm-mt"><SubmitButton busy="Uploading…">{waiting ? "Save and make client" : "Save payment"}</SubmitButton></div>
              </form>
            </details>
            <div className="lm-docs">
              {(pays ?? []).map((p) => (
                <a key={p.id} href={`/api/proof/${p.id}`} target="_blank" className="rowcard">
                  {p.proof_path.endsWith(".pdf") ? <Icon name="doc" /> : <img src={`/api/proof/${p.id}`} alt="" className="lm-thumb" loading="lazy" />}
                  <div className="rowcard-b"><div className="row"><b>{money(p.amount, p.currency)}</b><span className={`tag ${PAY_STATUS[p.status].tone}`}>{PAY_STATUS[p.status].label}</span></div>
                    <div className="muted">{p.method}, {dateOnly(p.paid_on)}{p.reject_reason ? `. Rejected: ${p.reject_reason}` : ""}</div></div>
                </a>
              ))}
            </div>
          </section>
          <section className="card">
            <div className="card-h"><b>Contracts</b></div>
            <form action={createContract} className="set-inline">
              <input type="hidden" name="client_id" value={c.id} />
              <select name="template_id" className="lm-select" required>
                {(tpls ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <button className="btn btn-pri"><Icon name="doc" /> Make contract</button>
            </form>
            <div className="lm-docs">
              {(contracts ?? []).map((k) => (
                <Link key={k.id} href={`/contracts/${k.id}`} className="rowcard">
                  <Icon name="doc" />
                  <div className="rowcard-b"><div className="row"><b>{k.number}</b><span className={`tag ${ST[k.status] ?? ""}`}>{k.status}</span></div>
                    <div className="muted lm-ell">{k.title} · {dateOnly(k.created_at)}</div></div>
                </Link>
              ))}
              {!contracts?.length && <p className="muted">No contract yet.</p>}
            </div>
          </section>
          <section className="card">
            <div className="card-h"><b>Invoices</b></div>
            <form action={createInvoice}>
              <input type="hidden" name="client_id" value={c.id} />
              <button className="btn btn-pri"><Icon name="plus" /> New invoice</button>
            </form>
            <div className="lm-docs">
              {(invoices ?? []).map((i) => (
                <Link key={i.id} href={`/invoices/${i.id}`} className="rowcard">
                  <Icon name="doc" />
                  <div className="rowcard-b"><div className="row"><b>{i.number}</b><span className={`tag ${ST[i.status] ?? ""}`}>{i.status}</span></div>
                    <div className="muted">{money(i.total, i.currency)} · issued {dateOnly(i.issue_date)}{i.due_date ? ` · due ${dateOnly(i.due_date)}` : ""}</div></div>
                </Link>
              ))}
              {!invoices?.length && <p className="muted">No invoice yet.</p>}
            </div>
          </section>
        </div>
      </div>
    </Shell>
  );
}
