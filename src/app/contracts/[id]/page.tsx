import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { Icon } from "@/components/Icon";
import { PrintButton } from "@/components/PrintButton";
import { saveContract } from "@/app/actions";
import { md } from "@/lib/md";
import { getCompany } from "@/lib/company";
import { dateOnly } from "@/lib/fmt";

export default async function ContractPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ err?: string; edit?: string }> }) {
  const me = await requireStaff();
  const { id } = await params;
  const { err, edit } = await searchParams;
  const sb = await db();
  const { data: k } = await sb.from("contracts").select("*, clients(id,business_name)").eq("id", Number(id)).maybeSingle();
  if (!k) notFound();
  const co = await getCompany();
  const client = k.clients as unknown as { id: number; business_name: string };
  const status = (s: string, label: string) => (
    <form action={saveContract}><input type="hidden" name="contract_id" value={k.id} /><input type="hidden" name="status" value={s} /><button className="btn btn-sec" disabled={k.status === s}>{label}</button></form>
  );
  return (
    <Shell me={me} active={me.role === "admin" ? "Active clients" : "Leads"} title={k.number}
      actions={<Link href={`/clients/${client.id}`} className="btn btn-sec btn-icon" title="Back"><Icon name="back" /></Link>}>
      {err && <p className="lm-err lm-pad">{err}</p>}
      <div className="lm-doc-bar no-print">
        <span className={`tag ${k.status === "signed" ? "tag-ok" : k.status === "sent" ? "tag-ai" : ""}`}>{k.status}{k.signed_at ? ` ${dateOnly(k.signed_at)}` : ""}</span>
        {!edit && <Link href={`/contracts/${k.id}?edit=1`} className="btn btn-sec"><Icon name="edit" /> Edit text</Link>}
        <a href={`/contracts/${k.id}/doc`} target="_blank" className="btn btn-pri"><Icon name="doc" /> Designed contract (PDF)</a>
        <PrintButton />
        {status("sent", "Mark sent")}{status("signed", "Mark signed")}{status("cancelled", "Cancel")}
      </div>
      {edit ? (
        <form action={saveContract} className="card lm-narrow no-print">
          <input type="hidden" name="contract_id" value={k.id} />
          <label className="lm-field"><span>Title</span><input name="title" defaultValue={k.title} /></label>
          <label className="lm-field"><span>Text. # heading, **bold**, - list</span><textarea name="body" rows={24} defaultValue={k.body} className="lm-mono" /></label>
          <div className="set-actions"><button className="btn btn-pri">Save</button><Link href={`/contracts/${k.id}`} className="btn btn-sec">Cancel</Link></div>
        </form>
      ) : (
        <article className="lm-paper">
          <header className="lm-paper-h">
            <img src="/brand/nemax-mark.png" alt="" width={40} height={40} />
            <div><b>{co.name}</b><div className="muted">{[co.address, co.email, co.website].filter(Boolean).join(" · ")}</div></div>
            <div className="ml lm-paper-no">{k.number}</div>
          </header>
          <div className="lm-md" dangerouslySetInnerHTML={{ __html: md(k.body) }} />
        </article>
      )}
    </Shell>
  );
}
