import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { Icon } from "@/components/Icon";
import { AutoRefresh } from "@/components/AutoRefresh";
import { SubmitButton } from "@/components/SubmitButton";
import { reviewPayment } from "@/app/actions";
import { money, dateOnly, when, PAY_STATUS } from "@/lib/fmt";

export const metadata = { title: "Payments" };
const VIEWS = [{ id: "pending", label: "To check" }, { id: "verified", label: "Confirmed" }, { id: "rejected", label: "Rejected" }];

export default async function Payments({ searchParams }: { searchParams: Promise<{ err?: string; view?: string }> }) {
  const me = await requireAdmin();
  const { err, view: v } = await searchParams;
  const view = VIEWS.some((x) => x.id === v) ? v! : "pending";
  const sb = await db();
  const [{ data: rows }, { data: people }] = await Promise.all([
    sb.from("payments").select("*, clients(id,business_name,code,plan,monthly_fee,setup_fee), invoices(id,number,total)").eq("status", view).order("created_at", { ascending: view === "pending" }).limit(200),
    sb.from("profiles").select("id,name"),
  ]);
  const who = (id: string | null) => people?.find((p) => p.id === id)?.name ?? "";
  return (
    <Shell me={me} active="Payments" title="Payments">
      <AutoRefresh />
      {err && <p className="lm-err lm-pad">{err}</p>}
      <div className="tabs lm-tabs">{VIEWS.map((x) => <Link key={x.id} href={`/payments?view=${x.id}`} className={view === x.id ? "on" : ""}>{x.label}</Link>)}<span className="muted lm-count">{rows?.length ?? 0}</span></div>
      {view === "pending" && <p className="muted lm-pad">Check your bank or wallet first, then confirm. Only confirmed money counts on the dashboard.</p>}
      <div className="lm-pays">
        {(rows ?? []).map((p) => {
          const c = p.clients as { id: number; business_name: string; code: string; plan: string | null; monthly_fee: number | null; setup_fee: number | null } | null;
          const inv = p.invoices as { id: number; number: string; total: number } | null;
          const pdf = p.proof_path.endsWith(".pdf");
          const expect = inv ? Number(inv.total) : c ? Number(c.monthly_fee ?? 0) + Number(c.setup_fee ?? 0) : 0;
          return (
            <article key={p.id} className="card lm-paycard">
              <a href={`/api/proof/${p.id}`} target="_blank" className="lm-proof" title="Open the proof">
                {pdf ? <span><Icon name="doc" size={26} />PDF receipt</span> : <img src={`/api/proof/${p.id}`} alt="Payment proof" loading="lazy" />}
              </a>
              <div className="lm-paycard-b">
                <div className="lm-lead-h"><div><div className="lm-lead-n">{money(p.amount, p.currency)}</div>{c && <Link href={`/clients/${c.id}`} className="callcard-link">{c.business_name}</Link>}</div><span className={`tag ${PAY_STATUS[p.status].tone}`}>{PAY_STATUS[p.status].label}</span></div>
                <dl className="lm-dl">
                  <div><dt>Paid by</dt><dd>{p.method}</dd></div><div><dt>Paid on</dt><dd>{dateOnly(p.paid_on)}</dd></div>
                  {p.reference && <div><dt>Transaction ID</dt><dd>{p.reference}</dd></div>}
                  <div><dt>Added by</dt><dd>{who(p.uploaded_by)}, {when(p.created_at)}</dd></div>
                  {expect > 0 && <div><dt>{inv ? inv.number : `${c?.plan ?? "Plan"}: month + setup`}</dt><dd className={expect !== Number(p.amount) ? "lm-warn" : ""}>{money(expect)}</dd></div>}
                  {p.reject_reason && <div className="lm-dl-wide"><dt>Why rejected</dt><dd>{p.reject_reason}</dd></div>}
                </dl>
                {p.status === "pending" && (
                  <div className="lm-review">
                    <form action={reviewPayment}><input type="hidden" name="payment_id" value={p.id} /><input type="hidden" name="decision" value="ok" /><SubmitButton busy="Confirming…"><Icon name="check" /> Money received</SubmitButton></form>
                    <details><summary className="btn btn-sec">Reject</summary>
                      <form action={reviewPayment} className="set-inline"><input type="hidden" name="payment_id" value={p.id} /><input type="hidden" name="decision" value="no" /><input name="reason" required placeholder="Why, the rep sees this" /><SubmitButton className="btn btn-sec">Reject</SubmitButton></form>
                    </details>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {!rows?.length && <div className="empty">{view === "pending" ? "Nothing to check." : "Nothing here yet."}</div>}
    </Shell>
  );
}
