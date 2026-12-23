import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { Icon } from "@/components/Icon";
import { money, dateOnly } from "@/lib/fmt";

export const metadata = { title: "Clients" };
const TONE: Record<string, string> = { active: "tag-ok", onboarding: "tag-ai", paused: "tag-warn", churned: "" };

export default async function Clients() {
  const me = await requireStaff();
  const sb = await db();
  const [{ data: clients }, { data: unpaid }] = await Promise.all([
    sb.from("clients").select("id,code,business_name,contact_name,city,plan,monthly_fee,currency,status,start_date").order("created_at", { ascending: false }),
    sb.from("invoices").select("client_id,total").eq("status", "sent"),
  ]);
  const mrr = (clients ?? []).filter((c) => ["active", "onboarding"].includes(c.status) && c.currency === "PKR").reduce((a, c) => a + Number(c.monthly_fee ?? 0), 0);
  const due = (unpaid ?? []).reduce((a, i) => a + Number(i.total), 0);
  return (
    <Shell me={me} active="Clients" title="Clients" actions={<Link href="/clients/new" className="btn btn-pri"><Icon name="plus" /> Add client</Link>}>
      <div className="stats lm-stats" style={{ ["--cols" as string]: "repeat(3, 1fr)" }}>
        <div className="stat"><div className="stat-k">Clients</div><div className="stat-v">{clients?.length ?? 0}</div></div>
        <div className="stat"><div className="stat-k">Monthly (active + onboarding)</div><div className="stat-v">{money(mrr)}</div></div>
        <div className="stat"><div className="stat-k">Invoices sent, not paid</div><div className="stat-v">{money(due)}</div></div>
      </div>
      <div className="lm-list">
        {(clients ?? []).map((c) => (
          <Link key={c.id} href={`/clients/${c.id}`} className="rowcard lm-row">
            <div className="rowcard-b">
              <div className="row"><b className="lm-ell">{c.business_name}</b><span className={`tag ${TONE[c.status] ?? ""}`}>{c.status}</span></div>
              <div className="muted lm-ell">{[c.code, c.contact_name, c.city].filter(Boolean).join(" · ")}</div>
              <div className="tags">{c.plan && <span className="tag">{c.plan}</span>}{c.monthly_fee && <span className="tag">{money(c.monthly_fee, c.currency)}/mo</span>}{c.start_date && <span className="tag">Since {dateOnly(c.start_date)}</span>}</div>
            </div>
          </Link>
        ))}
        {!clients?.length && <div className="empty">No clients yet. Close a lead and press "Make client".</div>}
      </div>
    </Shell>
  );
}
