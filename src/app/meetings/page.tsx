import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { Shell } from "@/components/Shell";
import { Icon } from "@/components/Icon";
import { MeetingRow } from "@/components/MeetingRow";
import type { Meeting } from "@/components/MeetingForm";
import { pkInput, pkToday } from "@/lib/fmt";

export const metadata = { title: "Meetings" };

type Row = Meeting & { owner_id: string; leads: { name: string; business_name: string | null; phone: string | null } };
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function Meetings({ searchParams }: { searchParams: Promise<{ m?: string; day?: string; owner?: string; err?: string }> }) {
  const me = await requireStaff();
  const sp = await searchParams;
  const today = pkToday();
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m ?? "") ? sp.m! : today.slice(0, 7);
  const [y, mo] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, mo - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const cells = Math.ceil((lead + new Date(Date.UTC(y, mo, 0)).getUTCDate()) / 7) * 7;
  const dayAt = (i: number) => new Date(Date.UTC(y, mo - 1, 1 - lead + i)).toISOString().slice(0, 10);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") ? sp.day : undefined;
  const sb = await db();
  const cols = "id,lead_id,owner_id,starts_at,minutes,kind,place,note,status,leads(name,business_name,phone)";
  let q = sb.from("meetings").select(cols).neq("status", "cancelled").gte("starts_at", `${dayAt(0)}T00:00:00+05:00`).lt("starts_at", `${dayAt(cells)}T00:00:00+05:00`).order("starts_at").limit(1000);
  let u = sb.from("meetings").select(cols).eq("status", "scheduled").order("starts_at").limit(50);
  if (sp.owner) { q = q.eq("owner_id", sp.owner); u = u.eq("owner_id", sp.owner); }
  const [{ data: a }, { data: b }, { data: people }] = await Promise.all([q, u, sb.rpc("staff_names")]);
  const rows = (a ?? []) as unknown as Row[];
  const names = (people ?? []) as { id: string; name: string }[];
  const byDay = new Map<string, Row[]>();
  for (const r of rows) { const d = pkInput(r.starts_at).slice(0, 10); byDay.set(d, [...(byDay.get(d) ?? []), r]); }
  const list = day ? byDay.get(day) ?? [] : ((b ?? []) as unknown as Row[]);
  const link = (p: Record<string, string | undefined>) => {
    const all = { m: month, owner: sp.owner, ...p };
    return `/meetings?${new URLSearchParams(Object.entries(all).filter((e): e is [string, string] => !!e[1]))}`;
  };
  const shift = (n: number) => new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7);
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o }).format(new Date(`${d}T00:00:00Z`));
  const clock = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  return (
    <Shell me={me} active="Meetings" title="Meetings">
      {sp.err && <p className="lm-err lm-pad">{sp.err}</p>}
      <div className="lm-calwrap">
        <section className="card">
          <div className="lm-cal-h">
            <Link href={link({ m: shift(-1), day: undefined })} className="btn btn-sec btn-icon" aria-label="Earlier month"><Icon name="back" /></Link>
            <b>{fmt(`${month}-01`, { month: "long", year: "numeric" })}</b>
            <Link href={link({ m: shift(1), day: undefined })} className="btn btn-sec btn-icon lm-flip" aria-label="Next month"><Icon name="back" /></Link>
            {month !== today.slice(0, 7) && <Link href={link({ m: undefined, day: undefined })} className="btn btn-sec">This month</Link>}
            {me.role === "admin" && (
              <form action="/meetings" className="set-inline ml">
                <input type="hidden" name="m" value={month} />
                <select name="owner" defaultValue={sp.owner ?? ""} className="lm-select" aria-label="Whose meetings"><option value="">Everyone</option>{names.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <button className="btn btn-sec">Show</button>
              </form>
            )}
          </div>
          <div className="lm-cal">
            {DAYS.map((d) => <div key={d} className="lm-cal-d">{d}</div>)}
            {Array.from({ length: cells }, (_, i) => dayAt(i)).map((d) => {
              const ms = byDay.get(d) ?? [];
              return (
                <Link key={d} href={link({ day: d === day ? undefined : d })} scroll={false} aria-label={`${fmt(d, { day: "numeric", month: "long" })}, ${ms.length} meetings`}
                  className={`lm-cal-c ${d.slice(0, 7) !== month ? "out" : ""} ${d === today ? "today" : ""} ${d === day ? "on" : ""}`}>
                  <i>{Number(d.slice(8))}</i>
                  {ms.slice(0, 3).map((m) => <span key={m.id} className={`lm-cal-m s-${m.status}`}><b>{clock(m.starts_at)}</b> {m.leads.business_name || m.leads.name}</span>)}
                  {ms.length > 3 && <span className="muted lm-cal-more">{ms.length - 3} more</span>}
                  {ms.length > 0 && <em>{ms.length}</em>}
                </Link>
              );
            })}
          </div>
        </section>
        <section className="card">
          <div className="card-h"><b>{day ? fmt(day, { weekday: "long", day: "numeric", month: "long" }) : "Coming up"}</b>{day && <Link href={link({ day: undefined })} className="link">Show all coming up</Link>}</div>
          {list.map((m) => <MeetingRow key={m.id} m={m} title={m.leads.business_name || m.leads.name} sub={[m.leads.business_name ? m.leads.name : null, me.role === "admin" ? names.find((p) => p.id === m.owner_id)?.name : null].filter(Boolean).join(" · ")} ret={link({ day })} />)}
          {!list.length && <p className="muted">{day ? "No meetings on this day." : "No meetings booked. Open a lead and choose Schedule a meeting."}</p>}
        </section>
      </div>
    </Shell>
  );
}
