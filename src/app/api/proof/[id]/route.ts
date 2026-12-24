import { NextResponse } from "next/server";
import { db } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// Opens a payment proof. The database decides who may see it: the admin, or the rep who owns that client.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const sb = await db();
  const { data: p } = await sb.from("payments").select("proof_path").eq("id", Number((await params).id)).maybeSingle();
  if (!p) return new NextResponse("Not found", { status: 404 });
  const { data } = await sb.storage.from("payment-proofs").createSignedUrl(p.proof_path, 60);
  if (!data) return new NextResponse("Not found", { status: 404 });
  return NextResponse.redirect(data.signedUrl, { headers: { "cache-control": "private, no-store" } });
}
