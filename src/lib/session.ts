// A sign-in is complete only after the phone code, and the code is asked again after 7 days.
export const CODE_DAYS = 7;

type Claims = { aal?: string; amr?: unknown } | null | undefined;

export function codeIsFresh(claims: Claims): boolean {
  if (claims?.aal !== "aal2" || !Array.isArray(claims.amr)) return false;
  const last = Math.max(0, ...(claims.amr as { method?: string; timestamp?: number }[]).filter((a) => a?.method === "totp").map((a) => Number(a.timestamp) || 0));
  return last > Date.now() / 1000 - CODE_DAYS * 86400;
}

// Login cookies: never readable by scripts, https only, not sent from other sites' forms.
export const COOKIE = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" } as const;
