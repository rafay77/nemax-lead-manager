import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { Icon } from "@/components/Icon";
import { money, dateOnly, CLIENT_STATUS } from "@/lib/fmt";

export const metadata = { title: "Clients" };

export default async function Clients() {
  const me = await requireStaff();
  const sb = await db();
  const [{ data: clients }, { data: unpaid }] = await Promise.all([
    sb.from("clients").select("id,code,business_name,contact_name,city,plan,monthly_fee,currency,status,start_date").order("created_at", { ascending: false }),
    sb.from("invoices").select("client_id,total").eq("status", "sent"),
  ]);
  const all = clients ?? [];
  const waiting = all.filter((c) => c.status === "awaiting_payment"), live = all.filter((c) => c.status !== "awaiting_payment");
  const mrr = live.filter((c) => ["active", "onboarding"].includes(c.status) && c.currency === "PKR").reduce((a, c) => a + Number(c.monthly_fee ?? 0), 0);
  const due = (unpaid ?? []).reduce((a, i) => a + Number(i.total), 0);
  const row = (c: (typeof all)[number]) => (
    <Link key={c.id} href={`/clients/${c.id}`} className="rowcard lm-row">
      <div className="rowcard-b">
        <div className="row"><b className="lm-ell">{c.business_name}</b><span className={`tag ${CLIENT_STATUS[c.status]?.tone ?? ""}`}>{CLIENT_STATUS[c.status]?.label ?? c.status}</span></div>
        <div className="muted lm-ell">{[c.code, c.contact_name, c.city].filter(Boolean).join(" · ")}</div>
        <div className="tags">{c.plan && <span className="tag">{c.plan}</span>}{c.monthly_fee && <span className="tag">{money(c.monthly_fee, c.currency)}/mo</span>}{c.start_date && c.status !== "awaiting_payment" && <span className="tag">Since {dateOnly(c.start_date)}</span>}</div>
      </div>
    </Link>
  );
  return (
    <Shell me={me} active={me.role === "admin" ? "Active clients" : "Clients"} title={me.role === "admin" ? "Clients" : "My clients"} actions={<Link href="/clients/new" className="btn btn-pri"><Icon name="plus" /> Add client</Link>}>
      <div className="stats lm-stats" style={{ ["--cols" as string]: "repeat(3, 1fr)" }}>
        <div className="stat"><div className="stat-k">{me.role === "admin" ? "Clients" : "My clients"}</div><div className="stat-v">{live.length}</div></div>
        {me.role === "admin" ? <div className="stat"><div className="stat-k">Monthly revenue</div><div className="stat-v">{money(mrr)}</div></div>
          : <div className="stat"><div className="stat-k">Waiting for payment</div><div className="stat-v">{waiting.length}</div></div>}
        <div className="stat"><div className="stat-k">Invoices sent, not paid</div><div className="stat-v">{money(due)}</div></div>
      </div>
      {waiting.length > 0 && <><div className="eyebrow lm-sec">Waiting for payment</div><div className="lm-list">{waiting.map(row)}</div><div className="eyebrow lm-sec">Clients</div></>}
      <div className="lm-list">
        {live.map(row)}
        {!live.length && <div className="empty">No clients yet. Close a lead and add the payment proof.</div>}
      </div>
    </Shell>
  );
}
