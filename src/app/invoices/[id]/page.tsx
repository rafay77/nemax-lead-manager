import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { Icon } from "@/components/Icon";
import { PrintButton } from "@/components/PrintButton";
import { InvoiceItems } from "@/components/InvoiceItems";
import { saveInvoice, setInvoiceStatus } from "@/app/actions";
import { getCompany } from "@/lib/company";
import { money, dateOnly } from "@/lib/fmt";

type Item = { description: string; qty: number; rate: number };

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; edit?: string }> }) {
  const me = await requireStaff();
  const { id } = await params;
  const { err, edit } = await searchParams;
  const sb = await db();
  const { data: inv } = await sb.from("invoices").select("*, clients(*)").eq("id", Number(id)).maybeSingle();
  if (!inv) notFound();
  const c = inv.clients as Record<string, string | null> & { id: number };
  const co = await getCompany();
  const items = (inv.items ?? []) as Item[];
  const cur = inv.currency;
  const status = (s: string, label: string) => (
    <form action={setInvoiceStatus}><input type="hidden" name="invoice_id" value={inv.id} /><input type="hidden" name="status" value={s} /><button className="btn btn-sec" disabled={inv.status === s}>{label}</button></form>
  );
  return (
    <Shell me={me} active={me.role === "admin" ? "Active clients" : "Leads"} title={inv.number}
      actions={<Link href={`/clients/${c.id}`} className="btn btn-sec btn-icon" title="Back"><Icon name="back" /></Link>}>
      {err && <p className="lm-err lm-pad">{err}</p>}
      <div className="lm-doc-bar no-print">
        <span className={`tag ${inv.status === "paid" ? "tag-ok" : inv.status === "sent" ? "tag-ai" : ""}`}>{inv.status}{inv.paid_at ? ` ${dateOnly(inv.paid_at)}` : ""}</span>
        {!edit && <Link href={`/invoices/${inv.id}?edit=1`} className="btn btn-sec"><Icon name="edit" /> Edit</Link>}
        <a href={`/invoices/${inv.id}/doc`} target="_blank" className="btn btn-pri"><Icon name="doc" /> Designed invoice (PDF)</a>
        <PrintButton />
        {status("sent", "Mark sent")}{inv.status !== "paid" && <Link href={`/clients/${c.id}#pay`} className="btn btn-sec"><Icon name="cash" /> Add payment proof</Link>}{me.role === "admin" && status("paid", "Mark paid")}{status("void", "Void")}
      </div>
      {edit ? (
        <form action={saveInvoice} className="card lm-narrow lm-wide-form no-print">
          <input type="hidden" name="invoice_id" value={inv.id} />
          <div className="lm-grid2">
            <label className="lm-field"><span>Issue date</span><input type="date" name="issue_date" defaultValue={inv.issue_date} /></label>
            <label className="lm-field"><span>Due date</span><input type="date" name="due_date" defaultValue={inv.due_date ?? ""} /></label>
          </div>
          <InvoiceItems items={items} taxRate={Number(inv.tax_rate)} cur={cur} />
          <label className="lm-field"><span>Notes and payment details</span><textarea name="notes" rows={4} defaultValue={inv.notes ?? ""} /></label>
          <div className="set-actions"><button className="btn btn-pri">Save</button><Link href={`/invoices/${inv.id}`} className="btn btn-sec">Cancel</Link></div>
        </form>
      ) : (
        <article className="lm-paper">
          <header className="lm-paper-h">
            <img src="/brand/nemax-mark.png" alt="" width={40} height={40} />
            <div><b>{co.name}</b><div className="muted">{co.address}</div><div className="muted">{[co.email, co.phone, co.website].filter(Boolean).join(" · ")}</div>{co.ntn && <div className="muted">NTN {co.ntn}</div>}</div>
            <div className="ml lm-paper-no"><div className="lm-inv-t">Invoice</div>{inv.number}</div>
          </header>
          <div className="lm-inv-meta">
            <div><div className="eyebrow">Bill to</div><b>{c.business_name}</b>
              <div>{c.contact_name}</div><div className="muted">{[c.address, c.city].filter(Boolean).join(", ")}</div><div className="muted">{[c.phone, c.email].filter(Boolean).join(" · ")}</div>{c.ntn && <div className="muted">NTN {c.ntn}</div>}</div>
            <div className="lm-inv-dates">
              <div><span className="muted">Issued</span> {dateOnly(inv.issue_date)}</div>
              {inv.due_date && <div><span className="muted">Due</span> {dateOnly(inv.due_date)}</div>}
              <div><span className="muted">Client ID</span> {c.code}</div>
            </div>
          </div>
          <table className="lm-inv-table">
            <thead><tr><th>Description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
            <tbody>{items.map((it, i) => (<tr key={i}><td>{it.description}</td><td>{it.qty}</td><td>{money(it.rate, cur)}</td><td>{money(it.qty * it.rate, cur)}</td></tr>))}</tbody>
          </table>
          <div className="lm-tot lm-tot-print">
            <div><span>Subtotal</span><b>{money(inv.subtotal, cur)}</b></div>
            {Number(inv.tax) > 0 && <div><span>Tax {Number(inv.tax_rate)}%</span><b>{money(inv.tax, cur)}</b></div>}
            <div className="lm-tot-g"><span>Total</span><b>{money(inv.total, cur)}</b></div>
          </div>
          {inv.status === "paid" && <div className="lm-paid">PAID</div>}
          {inv.notes && <div className="lm-inv-notes">{inv.notes}</div>}
        </article>
      )}
    </Shell>
  );
}
