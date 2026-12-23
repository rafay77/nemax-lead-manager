import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { addUser, updateUser } from "@/app/actions";

export const metadata = { title: "Team" };

export default async function Team({ searchParams }: { searchParams: Promise<{ err?: string; ok?: string }> }) {
  const me = await requireAdmin();
  const { err, ok } = await searchParams;
  const sb = await db();
  const { data: people } = await sb.from("profiles").select("*").order("created_at");
  return (
    <Shell me={me} active="Team" title="Team">
      {err && <p className="lm-err lm-pad">{err}</p>}
      {ok && <p className="lm-ok lm-pad">{ok === "added" ? "Login created. Send the email and password to the rep." : "Saved."}</p>}
      <div className="settings lm-settings">
        <section className="card">
          <h3>Add a sales rep</h3>
          <p className="muted">They sign in with this email and password. New leads are shared between active reps in turn.</p>
          <form action={addUser} className="lm-grid2">
            <label className="lm-field"><span>Name</span><input name="name" required /></label>
            <label className="lm-field"><span>Phone</span><input name="phone" type="tel" /></label>
            <label className="lm-field"><span>Email (their login)</span><input name="email" type="email" required /></label>
            <label className="lm-field"><span>Password (8+ characters)</span><input name="password" minLength={8} required /></label>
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
                <input name="password" placeholder="New password" minLength={8} className="lm-pw" />
                <button className="btn btn-sec">Save</button>
              </form>
            ))}
          </div>
          <p className="muted">Switching a rep off stops new leads going to them. Move their open leads from the dashboard.</p>
        </section>
      </div>
    </Shell>
  );
}
