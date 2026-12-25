import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { addUser, resetPhone, updateUser } from "@/app/actions";

export const metadata = { title: "Team" };

export default async function Team({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const me = await requireAdmin();
  const { err, ok } = await searchParams;
  const sb = await db();
  const { data: people } = await sb.from("profiles").select("*").order("created_at");
  return (
    <Shell me={me} active="Team" title="Team">
      {err && <p className="lm-err lm-pad">{err}</p>}
      {ok && <p className="lm-ok lm-pad">{ok === "added" ? "Login created. Send the email and password to the rep. Reps need only these. An admin also links a phone at the first sign-in." : ok === "phone" ? "Phone unlinked and signed out. They link a phone again at the next sign-in." : "Saved."}</p>}
      <div className="settings lm-settings">
        <section className="card">
          <h3>Add a sales rep</h3>
          <p className="muted">They sign in with this email and password. New leads are shared between active reps in turn.</p>
          <form action={addUser} className="lm-grid2">
            <label className="lm-field"><span>Name</span><input name="name" required /></label>
            <label className="lm-field"><span>Phone</span><input name="phone" type="tel" /></label>
            <label className="lm-field"><span>Email (their login)</span><input name="email" type="email" required /></label>
            <label className="lm-field"><span>Password (12+ characters)</span><input name="password" minLength={12} required /></label>
            <label className="lm-field"><span>Role</span><select name="role" defaultValue="rep"><option value="rep">Sales rep</option><option value="admin">Admin</option></select></label>
            <div className="lm-field lm-end"><button className="btn btn-pri">Create login</button></div>
          </form>
        </section>
        <section className="card">
          <h3>People</h3>
          <div className="team">
            {(people ?? []).map((p) => (
              <form key={p.id} action={updateUser} className="team-row lm-team-row">
                <input type="hidden" name="user_id" value={p.id} />
                <div className="lm-team-who"><b>{p.name || "No name"}</b><div className="muted">{p.email}{p.phone ? ` · ${p.phone}` : ""}</div></div>
                <select name="role" defaultValue={p.role} className="lm-select" disabled={p.id === me.id}>
                  <option value="rep">Sales rep</option><option value="admin">Admin</option><option value="pending">No access</option>
                </select>
                <select name="active" defaultValue={p.active ? "1" : "0"} className="lm-select" disabled={p.id === me.id}>
                  <option value="1">Active</option><option value="0">Switched off</option>
                </select>
                {p.role === "rep" && (
                  <>
                    <select name="takes_leads" defaultValue={p.takes_leads ? "1" : "0"} className="lm-select"><option value="1">Gets new leads</option><option value="0">No new leads</option></select>
                    <label className="lm-tgt"><input name="call_target" type="number" min={0} max={500} defaultValue={p.call_target} /> calls a day</label>
                  </>
                )}
                <input name="password" placeholder="New password" minLength={12} className="lm-pw" />
                <button className="btn btn-sec">Save</button>
                {p.id !== me.id && p.role === "admin" && <button className="btn btn-sec" formAction={resetPhone} formNoValidate>Lost phone</button>}
              </form>
            ))}
          </div>
          <p className="muted">New leads go in turn to every rep who gets new leads. If nobody does, they come to you. Move open leads between reps from the dashboard.</p>
        </section>
      </div>
    </Shell>
  );
}
