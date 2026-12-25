import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import { verdict } from "@/lib/fmt";

export const dynamic = "force-dynamic";

// What the signed-in person should be told about: every new lead since the last check, leads the admin gave them, known leads who came back, and meetings starting in 10 minutes.
export async function GET(req: Request) {
  const sb = await db();
  const { data: auth } = await sb.auth.getClaims();
  const uid = auth?.claims?.sub;
  if (!uid) return NextResponse.json({}, { status: 401 });
  const now = Date.now();
  const asked = Date.parse(new URL(req.url).searchParams.get("after") ?? "");
  // 20 seconds of overlap, so a lead saved during the last check is not missed. The page skips the ones it has shown. After a break: the last 12 hours.
  const after = Math.max(Number.isNaN(asked) ? now : asked - 20_000, now - 12 * 3600_000);
  const iso = (t: number) => new Date(t).toISOString();
  const card = "id,name,business_name,city,ai_verdict,owner_id";
  const [{ data: leads, error }, { data: given }, { data: again }, { data: meets }] = await Promise.all([
    sb.from("leads").select(`${card},created_at`).gt("created_at", iso(after))
      .or(`created_by.is.null,created_by.neq.${uid}`).not("stage", "in", "(won,lost,not_qualified,trash)").order("created_at").limit(50),
    sb.from("activities").select(`id,leads!inner(${card})`).eq("kind", "assign").neq("user_id", uid).eq("leads.owner_id", uid).gt("created_at", iso(after)).order("created_at").limit(50),
    // Known leads who filled the form again: told once their new AI call is over.
    sb.from("leads").select(`${card},last_form_at`).or(`owner_id.is.null,owner_id.eq.${uid}`).gt("ai_called_at", iso(after)).gt("form_count", 1)
      .gt("last_form_at", iso(now - 2 * 3600_000)).not("stage", "in", "(won,lost,not_qualified,trash)").order("ai_called_at").limit(50),
    sb.from("meetings").select("id,lead_id,starts_at,leads(name,business_name)").eq("owner_id", uid).eq("status", "scheduled").gt("starts_at", iso(now - 60_000)).lt("starts_at", iso(now + 10 * 60_000)).limit(10),
  ]);
  if (error) return NextResponse.json({}, { status: 502 });
  const about = (l: { business_name: string | null; city: string | null; ai_verdict: string | null }) =>
    [l.business_name, l.city, l.ai_verdict ? `AI call: ${verdict(l.ai_verdict)!.label}` : null].filter(Boolean).join(" · ") || "Open it to acquire";
  return NextResponse.json({
    now: iso(now),
    items: [
      ...(leads ?? []).map((l) => ({
        key: `l${l.id}`, href: `/leads/${l.id}`, title: `New lead: ${l.name || "No name"}`,
        text: about(l),
      })),
      ...(given ?? []).map((g) => {
        const l = g.leads as unknown as { id: number; name: string; business_name: string | null; city: string | null; ai_verdict: string | null };
        return { key: `g${g.id}`, href: `/leads/${l.id}`, title: `Given to you: ${l.name || "No name"}`, text: about(l) };
      }),
      ...(again ?? []).filter((l) => !leads?.some((x) => x.id === l.id)).map((l) => ({
        key: `a${l.id}-${l.last_form_at}`, href: `/leads/${l.id}`, title: `Back again: ${l.name || "No name"}`, text: about(l),
      })),
      ...(meets ?? []).map((m) => {
        const l = m.leads as unknown as { name: string; business_name: string | null };
        return { key: `m${m.id}-${m.starts_at}`, href: `/leads/${m.lead_id}`, title: `Meeting soon: ${l.business_name || l.name}`,
          text: `Starts at ${new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit" }).format(new Date(m.starts_at))}` };
      }),
    ],
  }, { headers: { "cache-control": "no-store" } });
}
