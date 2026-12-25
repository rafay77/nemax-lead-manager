import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "./supabase";
import { codeIsFresh } from "./session";

export type Role = "admin" | "rep" | "pending";
export type Me = { id: string; name: string; email: string | null; role: Role };

export const getMe = cache(async (): Promise<Me | null> => {
  const sb = await db();
  const { data: auth } = await sb.auth.getClaims();
  const uid = auth?.claims?.sub;
  if (!uid) return null;
  const coded = codeIsFresh(auth.claims);
  const email = (auth.claims.email as string | undefined) ?? null;
  const { data } = await sb.from("profiles").select("id,name,email,role,active").eq("id", uid).maybeSingle();
  // No code in this sign-in: only a browser remembered by the database gets past.
  if (data?.active && data.role !== "rep" && !coded && !(await sb.rpc("me_role")).data) redirect("/login/code");
  if (!data || !data.active) return { id: uid, name: email ?? "", email, role: "pending" };
  return { id: data.id, name: data.name, email: data.email, role: data.role };
});

export async function requireStaff(): Promise<Me> {
  const me = await getMe();
  if (!me) redirect("/login");
  if (me.role === "pending") redirect("/login?e=pending");
  return me;
}

export async function requireAdmin(): Promise<Me> {
  const me = await requireStaff();
  if (me.role !== "admin") redirect("/queue");
  return me;
}
