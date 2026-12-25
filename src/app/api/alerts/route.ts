import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import { verdict } from "@/lib/fmt";

export const dynamic = "force-dynamic";

// What the signed-in person should be told about: leads given to them since the last check, and meetings starting in 10 minutes.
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
  const [{ data: leads, error }, { data: meets }] = await Promise.all([
    sb.from("leads").select("id,name,business_name,city,ai_verdict,assigned_at").eq("owner_id", uid).gt("assigned_at", iso(after))
      .or(`created_by.is.null,created_by.neq.${uid}`).not("stage", "in", "(won,lost,not_qualified)").order("assigned_at").limit(50),
    sb.from("meetings").select("id,lead_id,starts_at,leads(name,business_name)").eq("owner_id", uid).eq("status", "scheduled").gt("starts_at", iso(now - 60_000)).lt("starts_at", iso(now + 10 * 60_000)).limit(10),
  ]);
  if (error) return NextResponse.json({}, { status: 502 });
  return NextResponse.json({
    now: iso(now),
    items: [
      ...(leads ?? []).map((l) => ({
        key: `l${l.id}-${l.assigned_at}`, href: `/leads/${l.id}`, title: `New lead: ${l.name || "No name"}`,
        text: [l.business_name, l.city, l.ai_verdict ? `AI call: ${verdict(l.ai_verdict)!.label}` : null].filter(Boolean).join(" · ") || "Open it to call",
      })),
      ...(meets ?? []).map((m) => {
        const l = m.leads as unknown as { name: string; business_name: string | null };
        return { key: `m${m.id}-${m.starts_at}`, href: `/leads/${m.lead_id}`, title: `Meeting soon: ${l.business_name || l.name}`,
          text: `Starts at ${new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit" }).format(new Date(m.starts_at))}` };
      }),
    ],
  }, { headers: { "cache-control": "no-store" } });
}
