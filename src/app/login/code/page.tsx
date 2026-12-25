import { redirect } from "next/navigation";
import { db } from "@/lib/supabase";
import { codeIsFresh } from "@/lib/session";
import { signOut } from "@/app/actions";
import { CodeForm } from "@/components/CodeForm";

export const metadata = { title: "Phone code" };

export default async function Code() {
  const sb = await db();
  const { data } = await sb.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login");
  if (codeIsFresh(data.claims)) redirect("/");
  const { data: p } = await sb.from("profiles").select("role").eq("id", data.claims.sub).maybeSingle();
  if (p?.role === "rep" || (await sb.rpc("me_role")).data) redirect("/"); // reps and remembered browsers need no code
  const { data: f, error } = await sb.auth.mfa.listFactors();
  return (
    <div className="login">
      <div className="login-card">
        <img src="/brand/nemax-mark.png" alt="Nemax" width={44} height={44} className="lm-login-mark" />
        {error ? <p className="lm-err">Could not check your login. Reload the page.</p> : <CodeForm factorId={f.totp[0]?.id ?? null} />}
        <form action={signOut}><button className="btn btn-sec btn-wide">Sign in with another login</button></form>
      </div>
    </div>
  );
}
