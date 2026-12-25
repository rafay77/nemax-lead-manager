import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { LeadFields } from "@/components/LeadFields";
import { createLead } from "@/app/actions";

export const metadata = { title: "Add lead" };

export default async function NewLead({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const me = await requireStaff();
  const { err } = await searchParams;
  const sb = await db();
  const { data: reps } = me.role === "admin" ? await sb.from("profiles").select("id,name,role").in("role", ["rep", "admin"]).eq("active", true).order("name") : { data: [] };
  return (
    <Shell me={me} active="Leads" title="Add lead">
      <form action={createLead} className="card lm-narrow">
        {err && <p className="lm-err">{err}</p>}
        <LeadFields full={false} />
        {me.role === "admin" && (
          <label className="lm-field"><span>Lead handler</span>
            <select name="owner_id" defaultValue="">
              <option value="">Nobody yet, anyone can acquire it</option>
              {reps!.map((r) => <option key={r.id} value={r.id}>{r.name}{r.role === "admin" ? " (admin)" : ""}</option>)}
            </select>
          </label>
        )}
        <div className="set-actions">
          <button className="btn btn-pri">Add lead</button>
          <Link href="/leads" className="btn btn-sec">Cancel</Link>
        </div>
      </form>
    </Shell>
  );
}
