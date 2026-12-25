import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { Board } from "@/components/Board";
import { AutoRefresh } from "@/components/AutoRefresh";
import { handling, OPEN_STAGES, CLOSED_STAGES, when, isLate, verdict } from "@/lib/fmt";

export const metadata = { title: "Board" };

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ owner?: string }> }) {
  const me = await requireStaff();
  const { owner } = await searchParams;
  const sb = await db();
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const cols = "id,name,business_name,city,stage,next_action_at,owner_id,ai_verdict,note_count,last_note,assigned_at,created_at,last_contact_at,handler_called";
  let open = sb.from("leads").select(cols).in("stage", OPEN_STAGES).order("next_action_at", { nullsFirst: false }).limit(600);
  let closed = sb.from("leads").select(cols).in("stage", CLOSED_STAGES).gte("updated_at", since).order("updated_at", { ascending: false }).limit(400);
  if (owner === "none") { open = open.is("owner_id", null); closed = closed.is("owner_id", null); }
  else if (owner) { open = open.eq("owner_id", owner); closed = closed.eq("owner_id", owner); }
  const [{ data: a }, { data: b }, { data: people }] = await Promise.all([open, closed, sb.rpc("staff_names")]);
  const team = (people ?? []) as { id: string; name: string }[];
  const name = (id: string | null) => team.find((p) => p.id === id)?.name ?? "Someone";
  const cards = [...(a ?? []), ...(b ?? [])].map((l) => ({
    id: l.id, name: l.name, business_name: l.business_name, city: l.city, stage: l.stage,
    next: l.next_action_at ? when(l.next_action_at) : "", late: isLate(l), ai: verdict(l.ai_verdict), notes: l.note_count, note: l.last_note, handler: handling(l, l.owner_id === me.id ? "You" : name(l.owner_id)),
    free: !l.owner_id && l.stage !== "won", canMove: !!l.owner_id && (me.role === "admin" || l.owner_id === me.id),
  }));
  return (
    <Shell me={me} active="Board" title="Board" wide
      actions={(
        <form action="/board" className="set-inline">
          <select name="owner" defaultValue={owner ?? ""} className="lm-select">
            <option value="">Any lead handler</option>
            <option value="none">Nobody yet</option>
            {team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="btn btn-sec">Show</button>
        </form>
      )}>
      <AutoRefresh seconds={12} />
      <p className="muted lm-pad">Acquire a lead to move it. Any free lead can go straight to Trash. Closed columns show the last 30 days.</p>
      <Board cards={cards} />
    </Shell>
  );
}
