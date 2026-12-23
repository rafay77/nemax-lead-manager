import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { saveTemplate, deleteTemplate, saveCompany } from "@/app/actions";
import { getCompany } from "@/lib/company";

export const metadata = { title: "Settings" };
const PLACEHOLDERS = "contract_number, today, business_name, contact_name, contact_title, phone, email, address, city, industry, ntn, plan, currency, monthly_fee, setup_fee, start_date, client_code, rep_name";

export default async function Settings({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const me = await requireAdmin();
  const { err, ok } = await searchParams;
  const sb = await db();
  const [{ data: tpls }, co] = await Promise.all([sb.from("templates").select("*").order("kind").order("id"), getCompany()]);
  return (
    <Shell me={me} active="Settings" title="Settings">
      {err && <p className="lm-err lm-pad">{err}</p>}
      {ok && <p className="lm-ok lm-pad">Saved.</p>}
      <div className="settings lm-settings">
        <section className="card">
          <h3>Backup</h3>
          <p className="muted">The free database keeps no backups. Download one regularly and keep it safe. It holds every lead, call, client, contract and invoice.</p>
          <div className="set-actions"><a href="/api/backup" className="btn btn-pri">Download full backup (JSON)</a><a href="/api/backup?format=csv" className="btn btn-sec">Leads as CSV</a></div>
        </section>

        <section className="card">
          <h3>Company details on contracts and invoices</h3>
          <form action={saveCompany} className="lm-grid2">
            {(["name", "address", "email", "phone", "website", "ntn"] as const).map((k) => (
              <label key={k} className="lm-field"><span>{k === "ntn" ? "NTN" : k[0].toUpperCase() + k.slice(1)}</span><input name={k} defaultValue={co[k]} /></label>
            ))}
            <div className="lm-field lm-end"><button className="btn btn-pri">Save</button></div>
          </form>
        </section>

        <section className="card">
          <h3>Contract and invoice templates</h3>
          <p className="muted">Contracts fill these in from the client: <code>{"{{business_name}}"}</code> and so on. Available: {PLACEHOLDERS}. The invoice template is the default notes and payment details text.</p>
          {(tpls ?? []).map((t) => (
            <details key={t.id} className="lm-tpl">
              <summary><b>{t.name}</b> <span className="tag">{t.kind}</span>{t.is_default && <span className="tag tag-ok">default</span>}</summary>
              <form action={saveTemplate} className="set-form">
                <input type="hidden" name="template_id" value={t.id} />
                <input type="hidden" name="kind" value={t.kind} />
                <input name="name" defaultValue={t.name} />
                <textarea name="body" rows={16} defaultValue={t.body} className="lm-mono" />
                <label className="lm-check"><input type="checkbox" name="is_default" value="1" defaultChecked={t.is_default} /> Default</label>
                <div className="set-actions"><button className="btn btn-pri">Save</button></div>
              </form>
              <form action={deleteTemplate}><input type="hidden" name="template_id" value={t.id} /><button className="link danger">Delete template</button></form>
            </details>
          ))}
          <details className="lm-tpl">
            <summary><b>+ New template</b></summary>
            <form action={saveTemplate} className="set-form">
              <select name="kind" className="lm-select"><option value="contract">Contract</option><option value="invoice">Invoice notes</option></select>
              <input name="name" placeholder="Name, e.g. Growth plan agreement" required />
              <textarea name="body" rows={14} className="lm-mono" placeholder={"# Service Agreement\n\nBetween Nemax AI and **{{business_name}}**..."} required />
              <label className="lm-check"><input type="checkbox" name="is_default" value="1" /> Default</label>
              <div className="set-actions"><button className="btn btn-pri">Add template</button></div>
            </form>
          </details>
        </section>
      </div>
    </Shell>
  );
}
