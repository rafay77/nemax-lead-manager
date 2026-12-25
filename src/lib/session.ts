// Everyone signs in again after 7 days. The admin also needs the phone code; reps use their password only.
// The database checks the same rules in me_role().
export const CODE_DAYS = 7;

type Claims = { aal?: string; amr?: unknown } | null | undefined;

function recent(claims: Claims, methods: string[]): boolean {
  if (!Array.isArray(claims?.amr)) return false;
  const last = Math.max(0, ...(claims.amr as { method?: string; timestamp?: number }[]).filter((a) => methods.includes(a?.method ?? "")).map((a) => Number(a.timestamp) || 0));
  return last > Date.now() / 1000 - CODE_DAYS * 86400;
}
export const codeIsFresh = (claims: Claims): boolean => claims?.aal === "aal2" && recent(claims, ["totp"]);
export const signInIsFresh = (claims: Claims): boolean => recent(claims, ["password", "totp"]);

// Set after the admin's phone code, so this browser does not ask for a new one after every log out.
export const BROWSER_KEY = "nx_browser";

// Login cookies: never readable by scripts, https only, not sent from other sites' forms.
export const COOKIE = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" } as const;
