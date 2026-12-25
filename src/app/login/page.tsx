import { signIn } from "@/app/actions";

export const metadata = { title: "Sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ err?: string; e?: string }> }) {
  const { err, e } = await searchParams;
  return (
    <div className="login">
      <form className="login-card" action={signIn}>
        <img src="/brand/nemax-mark.png" alt="Nemax" width={44} height={44} className="lm-login-mark" />
        <h1>Lead manager</h1>
        <p className="muted">Sign in with the login the admin gave you.</p>
        {(err || e) && <p className="lm-err">{e === "again" ? "It has been 7 days. Sign in again." : e === "pending" ? "Your login is not active yet. Ask the admin." : err}</p>}
        <input name="email" type="email" placeholder="Email" autoComplete="username" required />
        <input name="password" type="password" placeholder="Password" autoComplete="current-password" required />
        <button className="btn btn-pri btn-wide">Sign in</button>
      </form>
    </div>
  );
}
