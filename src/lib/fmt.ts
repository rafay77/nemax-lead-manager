export const TZ = "Asia/Karachi";

export const STAGES = [
  { id: "new", label: "New", tone: "ai" },
  { id: "contacted", label: "Contacted", tone: "" },
  { id: "follow_up", label: "Follow-up", tone: "warn" },
  { id: "qualified", label: "Qualified", tone: "ok" },
  { id: "demo", label: "Demo", tone: "ai" },
  { id: "proposal", label: "Proposal", tone: "warn" },
  { id: "won", label: "Won", tone: "ok" },
  { id: "not_qualified", label: "Not qualified", tone: "" },
  { id: "lost", label: "Lost", tone: "" },
  { id: "trash", label: "Trash", tone: "" },
] as const;
export type Stage = (typeof STAGES)[number]["id"];
export const OPEN_STAGES: Stage[] = ["new", "contacted", "follow_up", "qualified", "demo", "proposal"];
export const CLOSED_STAGES: Stage[] = ["won", "lost", "not_qualified", "trash"];
export const stageLabel = (s: string) => STAGES.find((x) => x.id === s)?.label ?? s;
export const stageTone = (s: string) => STAGES.find((x) => x.id === s)?.tone ?? "";

// What happened on the call, and the stage it moves the lead to by default.
export const RESULTS = [
  { id: "no_answer", label: "No answer", stage: "contacted" },
  { id: "busy", label: "Busy / call back", stage: "follow_up" },
  { id: "interested", label: "Interested", stage: "qualified" },
  { id: "demo_booked", label: "Demo booked", stage: "demo" },
  { id: "proposal_sent", label: "Pricing / proposal sent", stage: "proposal" },
  { id: "won", label: "Closed, paid", stage: "won" },
  { id: "not_interested", label: "Not interested", stage: "lost" },
  { id: "not_qualified", label: "Not a fit / junk", stage: "not_qualified" },
  { id: "wrong_number", label: "Wrong number", stage: "not_qualified" },
] as const;
export const resultLabel = (r: string | null) => RESULTS.find((x) => x.id === r)?.label ?? r ?? "";

export const LOST_REASONS = ["Price too high", "Not a business", "Wanted a job", "Already has a solution", "No budget now", "Not reachable", "Other"];
export const PLANS = [
  { name: "Starter", monthly: 7500, setup: 8999 },
  { name: "Growth", monthly: 13500, setup: 8999 },
  { name: "Max", monthly: 28500, setup: 0 },
  { name: "Custom", monthly: 0, setup: 0 },
];

export const PAY_METHODS = ["Bank transfer", "Raast", "Easypaisa", "JazzCash", "Cash", "Card", "Other"];
export const CLIENT_STATUS: Record<string, { label: string; tone: string }> = {
  awaiting_payment: { label: "Waiting for payment", tone: "tag-warn" }, onboarding: { label: "Onboarding", tone: "tag-ai" }, active: { label: "Active", tone: "tag-ok" },
  paused: { label: "Paused", tone: "tag-warn" }, churned: { label: "Churned", tone: "" },
};
export const PAY_STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "To check", tone: "tag-warn" }, verified: { label: "Confirmed", tone: "tag-ok" }, rejected: { label: "Rejected", tone: "" },
};
// What the AI call concluded.
export const VERDICTS: Record<string, { label: string; tone: string }> = {
  booked: { label: "Booked", tone: "tag-ok" }, hot: { label: "Hot", tone: "tag-ok" }, callback: { label: "Wants a callback", tone: "tag-ai" }, warm: { label: "Warm", tone: "tag-ai" }, maybe: { label: "Maybe", tone: "" }, answered: { label: "Answered", tone: "" },
  incomplete: { label: "Call cut short", tone: "" }, not_interested: { label: "Not interested", tone: "" }, not_qualified: { label: "Not a fit", tone: "" },
  wrong_number: { label: "Wrong number", tone: "" }, no_answer: { label: "No answer", tone: "" }, skipped: { label: "Not called", tone: "" }, opt_out: { label: "Do not call", tone: "tag-warn" },
};
export const verdict = (v: string | null) => (v ? VERDICTS[v] ?? { label: v.replace(/_/g, " "), tone: "" } : null);

const dtf = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...o });
export function when(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const day = (x: Date) => dtf({ year: "numeric", month: "2-digit", day: "2-digit" }).format(x);
  const t = dtf({ hour: "numeric", minute: "2-digit", hour12: true }).format(d).replace(" ", " ").toUpperCase();
  if (day(d) === day(now)) return `Today ${t}`;
  if (day(d) === day(new Date(now.getTime() + 864e5))) return `Tomorrow ${t}`;
  if (day(d) === day(new Date(now.getTime() - 864e5))) return `Yesterday ${t}`;
  return `${dtf({ day: "numeric", month: "short" }).format(d)}, ${t}`;
}
export const dateOnly = (iso: string | null | undefined) => (iso ? dtf({ day: "numeric", month: "short", year: "numeric" }).format(new Date(iso)) : "");
export function ago(iso: string | null | undefined): string {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}
export const money = (n: number | string | null | undefined, cur = "PKR") =>
  n == null || n === "" ? "" : `${cur === "PKR" ? "Rs" : cur} ${Number(n).toLocaleString("en-PK", { maximumFractionDigits: 2 })}`;

// Late = due more than 30 minutes ago and still open.
export const isLate = (l: { next_action_at: string | null; stage: string }) =>
  !!l.next_action_at && !CLOSED_STAGES.includes(l.stage as Stage) && Date.now() - new Date(l.next_action_at).getTime() > 30 * 60000;
export const isDue = (l: { next_action_at: string | null; stage: string }) =>
  !!l.next_action_at && !CLOSED_STAGES.includes(l.stage as Stage) && new Date(l.next_action_at).getTime() <= Date.now();

// Who is on a lead. No handler: idle. Taken but not called yet: waiting. Otherwise being worked on.
export function handling(l: { owner_id: string | null; assigned_at: string | null; created_at: string; last_contact_at: string | null; handler_called: boolean; stage: string }, who: string) {
  if (CLOSED_STAGES.includes(l.stage as Stage)) return l.owner_id ? { state: "closed", text: who, tone: "" } : null;
  if (!l.owner_id) return { state: "idle", text: `Idle, came in ${ago(l.created_at)}`, tone: "tag-warn" };
  if (!l.handler_called) return { state: "waiting", text: `${who} took it ${ago(l.assigned_at)}, no call yet`, tone: "tag-ai" };
  return { state: "working", text: `${who} ${who === "You" ? "are" : "is"} on it${l.last_contact_at ? `, called ${ago(l.last_contact_at)}` : ""}`, tone: "tag-ok" };
}

// "Today" boundaries in Pakistan time, as ISO strings.
export function pkDayStart(offsetDays = 0): string {
  const parts = dtf({ year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(Date.now() + offsetDays * 864e5));
  const g = (t: string) => parts.find((p) => p.type === t)!.value;
  return new Date(`${g("year")}-${g("month")}-${g("day")}T00:00:00+05:00`).toISOString();
}

export const telHref = (phone: string | null) => (phone ? `tel:${phone.replace(/[^\d+]/g, "")}` : undefined);
export function waHref(phone: string | null) {
  if (!phone) return undefined;
  let d = phone.replace(/\D/g, "");
  if (d.startsWith("0")) d = "92" + d.slice(1);
  return `https://wa.me/${d}`;
}

export const pkToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
export function mins(n: number | null | undefined): string {
  if (n == null) return "–";
  return n < 60 ? `${n} min` : n < 1440 ? `${Math.round(n / 6) / 10} h` : `${Math.round(n / 144) / 10} d`;
}
export const cap = (s: string | null) => (s ? s[0].toUpperCase() + s.slice(1) : "");

export const MEET_KINDS: Record<string, string> = { online: "Online", phone: "Phone call", visit: "In person" };
export const MEET_STATUS: Record<string, { label: string; tone: string }> = {
  scheduled: { label: "Booked", tone: "tag-ai" }, done: { label: "Done", tone: "tag-ok" }, no_show: { label: "No show", tone: "tag-warn" }, cancelled: { label: "Cancelled", tone: "" },
};
// Steps the admin ticks before a client is live. "Contract signed" is added by itself from the contract.
export const SETUP_STEPS = [
  { id: "details", label: "Business details collected" }, { id: "number", label: "Number assigned" },
  { id: "agent", label: "AI agent built" }, { id: "test", label: "Test call done" }, { id: "live", label: "Live" },
] as const;
// "YYYY-MM-DDTHH:mm" in Pakistan time, for datetime inputs.
export function pkInput(iso: string): string {
  const p = dtf({ year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}
