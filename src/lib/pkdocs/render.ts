import "server-only";
import { PLANS } from "./templates.js";

// Designed PK contract and invoice (templates.js, copied from sales-collateral/pk/client-docs). Re-copy it when the wording changes.
export const ASSETS = "/pkdocs/";
export const longDate = (iso: string | null | undefined) =>
  iso ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso)) : null;

export function planKey(plan: string | null | undefined): string | null {
  const p = (plan ?? "").trim().toLowerCase();
  return Object.keys(PLANS).find((k) => k === p || PLANS[k].name.toLowerCase() === p) ?? null;
}

type C = Record<string, string | number | null>;
export function clientBlock(c: C) {
  return {
    business: c.business_name ?? null,
    address: [c.address, c.city].filter(Boolean).join(", ") || null,
    contact: c.contact_name ?? null,
    role: c.contact_title ?? null,
    phone: c.phone ?? null,
  };
}

const PRINT = `<style>@media print{.nx-print{display:none}}</style><button class="nx-print" onclick="window.print()" style="position:fixed;right:16px;bottom:16px;z-index:9;font:500 14px 'Google Sans Flex',Arial;padding:12px 20px;border-radius:999px;border:0;background:#131515;color:#fff;box-shadow:0 8px 20px rgba(19,21,21,.18);cursor:pointer">Print / save PDF</button>`;
export const withPrint = (html: string) => html.replace("</body>", `${PRINT}</body>`);
export const htmlResponse = (html: string) =>
  new Response(withPrint(html), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
