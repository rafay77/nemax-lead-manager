import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { COOKIE, signInIsFresh } from "@/lib/session";

// What a page may load and run. Scripts need this request's one-time nonce, so injected code does not run.
function rules(nonce: string, doc: boolean) {
  const db = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const dev = process.env.NODE_ENV !== "production";
  // The printable contract and invoice have one inline handler, window.print(), allowed by its hash.
  const script = doc ? "'unsafe-hashes' 'sha256-MguIPR6qNR8D3B+eAlK+bIRTZe8t3wkOY4B/56Me9FU='" : `'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`;
  return [
    "default-src 'self'", `script-src ${script}`, "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com", `img-src 'self' data: blob: ${db}`, "connect-src 'self'", "worker-src 'self'",
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join("; ");
}

// Keeps the sign-in fresh and sends anyone without a recent one to /login. The admin's phone code is checked in lib/auth and in the database.
export async function proxy(req: NextRequest) {
  const p = req.nextUrl.pathname;
  const csp = rules(btoa(crypto.randomUUID()), /^\/(contracts|invoices)\/\d+\/doc$/.test(p));
  req.headers.set("content-security-policy", csp); // Next.js reads the nonce from here
  let res = NextResponse.next({ request: req });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookieOptions: COOKIE,
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });
  const { data } = await sb.auth.getClaims();
  const user = data?.claims?.sub;
  const open = p === "/login" || p === "/login/code" || p.startsWith("/api/cron") || p === "/api/intake";
  if (!open && (!user || !signInIsFresh(data?.claims))) {
    const go = NextResponse.redirect(new URL(user ? "/login?e=again" : "/login", req.url));
    res.cookies.getAll().forEach((c) => go.cookies.set(c));
    return go;
  }
  res.headers.set("content-security-policy", csp);
  return res;
}

export const config = { matcher: ["/((?!_next/static|_next/image|brand|icon.png|apple-icon.png|favicon.ico).*)"] };
