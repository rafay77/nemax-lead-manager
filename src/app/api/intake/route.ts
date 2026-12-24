import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

// Website forms and AI call results land here: POST { kind: "lead" | "call", data: {...} } with the header x-intake-key.
// The database checks the key (only its hash is stored) and does all the matching: one lead per phone number.
export async function POST(req: Request) {
  const key = req.headers.get("x-intake-key") ?? "";
  const raw = await req.text();
  if (key.length < 32 || raw.length > 20000) return NextResponse.json({ ok: false }, { status: 401 });
  let body: { kind?: string; data?: Record<string, unknown> };
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ ok: false, why: "bad json" }, { status: 400 }); }
  const data = Object.fromEntries(Object.entries(body.data ?? {}).filter(([, v]) => v != null).map(([k, v]) => [k, String(v).slice(0, 3000)]));
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data: r, error } = await sb.rpc("intake", { p_key: key, p_kind: body.kind ?? "", p: data });
  if (error) {
    console.error("INTAKE_FAILED", error.message);
    return NextResponse.json({ ok: false, why: "database" }, { status: 502 });
  }
  return NextResponse.json(r, { status: r?.why === "bad key" ? 401 : 200 });
}
