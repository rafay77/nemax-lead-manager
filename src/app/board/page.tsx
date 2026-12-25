import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { Board } from "@/components/Board";
import { OPEN_STAGES, when, isLate, verdict } from "@/lib/fmt";

export const metadata = { title: "Board" };

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ owner?: string }> }) {
  const me = await requireStaff();
  const { owner } = await searchParams;
  const sb = await db();
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const cols = "id,name,business_name,city,stage,next_action_at,owner_id,ai_verdict,note_count,last_note";
  let open = sb.from("leads").select(cols).in("stage", OPEN_STAGES).order("next_action_at", { nullsFirst: false }).limit(600);
  let closed = sb.from("leads").select(cols).in("stage", ["won", "lost", "not_qualified"]).gte("updated_at", since).order("updated_at", { ascending: false }).limit(200);
  if (owner) { open = open.eq("owner_id", owner); closed = closed.eq("owner_id", owner); }
  const [{ data: a }, { data: b }, { data: people }] = await Promise.all([open, closed, sb.from("profiles").select("id,name").in("role", ["rep", "admin"])]);
  const name = (id: string | null) => people?.find((p) => p.id === id)?.name ?? "Nobody";
  const cards = [...(a ?? []), ...(b ?? [])].map((l) => ({
    id: l.id, name: l.name, business_name: l.business_name, city: l.city, stage: l.stage,
    next: l.next_action_at ? when(l.next_action_at) : "", late: isLate(l), ai: verdict(l.ai_verdict), notes: l.note_count, note: l.last_note, owner: name(l.owner_id),
  }));
  return (
    <Shell me={me} active="Board" title="Board" wide
      actions={me.role === "admin" ? (
        <form action="/board" className="set-inline">
          <select name="owner" defaultValue={owner ?? ""} className="lm-select">
            <option value="">All reps</option>
            {people?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button className="btn btn-sec">Show</button>
        </form>
      ) : null}>
      <p className="muted lm-pad">Drag a card to move it. Closed columns show the last 30 days.</p>
      <Board cards={cards} showOwner={me.role === "admin"} />
    </Shell>
  );
}
