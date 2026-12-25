"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { BROWSER_KEY, CODE_DAYS, COOKIE } from "@/lib/session";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { RESULTS, PLANS, PAY_METHODS, OPEN_STAGES, SETUP_STEPS, pkToday, when } from "@/lib/fmt";
import type { Note } from "@/components/Notes";

const s = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const orNull = (v: string) => (v === "" ? null : v);
const num = (v: string) => (v === "" ? null : Number(v.replace(/,/g, "")));
// datetime-local from the form is Pakistan time
const pkTime = (v: string) => (v ? new Date(`${v.length === 16 ? v + ":00" : v}+05:00`).toISOString() : null);
const back = (path: string, err?: string) => redirect(err ? `${path}${path.includes("?") ? "&" : "?"}err=${encodeURIComponent(err)}` : path);

export async function signIn(f: FormData) {
  const sb = await db();
  const { error } = await sb.auth.signInWithPassword({ email: s(f, "email").toLowerCase(), password: s(f, "password") });
  if (error) back("/login", error.status === 429 ? "Too many tries. Wait a few minutes." : "Wrong email or password");
  const key = (await cookies()).get(BROWSER_KEY)?.value;
  if (key) await sb.rpc("open_remembered", { p_key: key }); // if this fails, the code page asks as usual
  redirect("/");
}

// First sign-in: a new secret for the authenticator app. Half-finished setups are cleared first.
export async function startCode(): Promise<{ id: string; qr: string; secret: string } | { err: string }> {
  const sb = await db();
  const { data: f, error: e1 } = await sb.auth.mfa.listFactors();
  if (e1) return { err: "Your sign-in ran out. Reload the page." };
  if (f.totp.length) return { err: "Your phone is already linked. Reload the page." };
  for (const x of f.all) await sb.auth.mfa.unenroll({ factorId: x.id });
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", issuer: "Nemax Leads", friendlyName: "Phone" });
  if (error) return { err: error.message };
  return { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export async function checkCode(factorId: string, code: string): Promise<{ err: string } | void> {
  const sb = await db();
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\D/g, "") });
  if (error) return { err: error.status === 429 ? "Too many tries. Wait a few minutes." : "That code did not work. Type the newest one." };
  const key = randomBytes(32).toString("hex");
  const { data: kept } = await sb.rpc("remember_browser", { p_key: key });
  if (kept) (await cookies()).set(BROWSER_KEY, key, { ...COOKIE, maxAge: CODE_DAYS * 86400 });
  redirect("/");
}

export async function signOut() {
  const sb = await db();
  await sb.auth.signOut({ scope: "local" }); // this browser only
  redirect("/login");
}

// ---- leads ------------------------------------------------------------------

export async function logCall(f: FormData) {
  await requireStaff();
  const sb = await db();
  const id = Number(s(f, "lead_id"));
  const ret = s(f, "return") || `/leads/${id}`;
  const result = s(f, "result");
  if (!RESULTS.some((r) => r.id === result)) back(ret, "Pick what happened on the call");
  const stage = s(f, "stage") || RESULTS.find((r) => r.id === result)!.stage;
  const closed = ["won", "lost", "not_qualified", "trash"].includes(stage);
  const next = closed ? null : pkTime(s(f, "next_at"));
  if (!closed && !next) back(ret, "Pick the next call date");
  if (next && new Date(next).getTime() < Date.now() - 5 * 60000) back(ret, "The next call date is in the past");
  // Closed, paid: the proof goes in first, it is what makes the lead a client.
  let clientId: number | null = null;
  if (stage === "won" && f.get("proof") instanceof File && (f.get("proof") as File).size) {
    const p = await savePayment(f, { lead: id });
    if (p.error) back(ret, p.error);
    clientId = p.clientId ?? null;
  }
  const { error } = await sb.rpc("log_call", {
    p_lead: id, p_result: result, p_note: s(f, "note"), p_next: next, p_stage: stage, p_lost_reason: s(f, "lost_reason") || null,
  });
  if (error) back(ret, error.message);
  revalidatePath("/", "layout");
  redirect(clientId ? `/clients/${clientId}?ok=client` : ret);
}

// Take charge of a free lead. The database lets only one person win.
export async function acquireLead(f: FormData) {
  await requireStaff();
  const sb = await db();
  const id = Number(s(f, "lead_id"));
  const ret = inApp(s(f, "return"), `/leads/${id}`);
  const { error } = await sb.rpc("acquire_lead", { p_lead: id });
  revalidatePath("/", "layout");
  if (error) back(ret, error.message);
  redirect(ret);
}

export async function releaseLead(f: FormData) {
  await requireStaff();
  const sb = await db();
  const id = Number(s(f, "lead_id"));
  const { error } = await sb.rpc("release_lead", { p_lead: id });
  if (error) back(`/leads/${id}`, error.message);
  revalidatePath("/", "layout");
  redirect(`/leads/${id}`);
}

export async function addNote(f: FormData) {
  const me = await requireStaff();
  const sb = await db();
  const id = Number(s(f, "lead_id"));
  const note = s(f, "note");
  if (note) {
    const { error } = await sb.from("activities").insert({ lead_id: id, user_id: me.id, kind: "note", note });
    if (error) back(`/leads/${id}`, error.message);
  }
  redirect(`/leads/${id}`);
}

// Notes from a lead card, without leaving the page.
export async function getNotes(leadId: number): Promise<Note[] | { err: string }> {
  await requireStaff();
  const sb = await db();
  const [{ data, error }, { data: people }] = await Promise.all([
    sb.from("activities").select("id,user_id,note,created_at").eq("lead_id", leadId).eq("kind", "note").order("created_at", { ascending: false }).limit(100),
    sb.rpc("staff_names"),
  ]);
  if (error) return { err: "The notes did not load" };
  return (data ?? []).map((n) => {
    const p = (people as { id: string; name: string; role: string }[] | null)?.find((x) => x.id === n.user_id);
    return { id: n.id, who: p?.name || (n.user_id ? "Someone" : "From the lead sheet"), admin: p?.role === "admin", at: when(n.created_at), note: n.note ?? "" };
  });
}

export async function addNoteTo(leadId: number, note: string): Promise<Note[] | { err: string }> {
  const me = await requireStaff();
  const text = note.trim().slice(0, 3000);
  if (!text) return { err: "Write something first" };
  const sb = await db();
  const { error } = await sb.from("activities").insert({ lead_id: leadId, user_id: me.id, kind: "note", note: text });
  if (error) return { err: "The note was not saved. Try again" };
  return getNotes(leadId);
}

// ---- meetings ------------------------------------------------------------------

const inApp = (path: string, other: string) => (/^\/(?!\/)/.test(path) ? path : other);

export async function bookMeeting(f: FormData) {
  await requireStaff();
  const sb = await db();
  const lead = Number(s(f, "lead_id"));
  const ret = inApp(s(f, "return"), `/leads/${lead}`);
  const { error } = await sb.rpc("book_meeting", {
    p_lead: lead, p_at: pkTime(s(f, "at")), p_minutes: Number(s(f, "minutes")) || 30, p_kind: s(f, "kind") || "online", p_place: s(f, "place"), p_note: s(f, "note"),
    p_id: Number(s(f, "meeting_id")) || null,
  });
  if (error) back(ret, error.message);
  revalidatePath("/", "layout");
  redirect(ret);
}

export async function setMeeting(f: FormData) {
  await requireStaff();
  const sb = await db();
  const ret = inApp(s(f, "return"), "/meetings");
  const { error } = await sb.rpc("set_meeting", { p_id: Number(s(f, "meeting_id")), p_status: s(f, "status") });
  if (error) back(ret, error.message);
  revalidatePath("/", "layout");
  redirect(ret);
}

// ---- active clients (admin) ------------------------------------------------------

export async function saveService(f: FormData) {
  await requireAdmin();
  const sb = await db();
  const id = Number(s(f, "client_id"));
  const { data: c } = await sb.from("clients").select("setup,status,live_on").eq("id", id).single();
  if (!c) back("/accounts", "Client not found");
  const old = (c!.setup ?? {}) as Record<string, string>;
  const setup = Object.fromEntries(SETUP_STEPS.filter((x) => f.has(`step_${x.id}`)).map((x) => [x.id, old[x.id] ?? pkToday()]));
  const live = !!setup.live && !old.live;
  const { error } = await sb.from("clients").update({
    setup, service_number: orNull(s(f, "service_number")), next_due: orNull(s(f, "next_due")),
    live_on: orNull(s(f, "live_on")) ?? (live ? pkToday() : null), ...(live && c!.status === "onboarding" ? { status: "active" } : {}),
  }).eq("id", id);
  if (error) back(`/clients/${id}`, error.message);
  revalidatePath("/", "layout");
  redirect(`/clients/${id}?ok=saved`);
}

const NOT_YOURS = "Press Acquire first. Only the lead handler and the admin can change a lead";
const LEAD_FIELDS = ["name", "phone", "email", "business_name", "industry", "city", "address", "website", "source", "campaign", "form_answer", "ai_summary", "plan_interest", "notes"];

export async function createLead(f: FormData) {
  const me = await requireStaff();
  const sb = await db();
  const row: Record<string, unknown> = {};
  for (const k of LEAD_FIELDS) row[k] = orNull(s(f, k));
  row.name = s(f, "name");
  row.source = s(f, "source") || "manual";
  if (!row.name || !row.phone) back("/leads/new", "Name and phone are needed");
  if (me.role === "admin" && s(f, "owner_id")) row.owner_id = s(f, "owner_id");
  const { data, error } = await sb.from("leads").insert(row).select("id").single();
  if (error) back("/leads/new", error.code === "23505" ? "A lead with this phone number already exists" : error.message);
  revalidatePath("/", "layout");
  redirect(`/leads/${data!.id}`);
}

export async function updateLead(f: FormData) {
  await requireStaff();
  const sb = await db();
  const id = Number(s(f, "lead_id"));
  const row: Record<string, unknown> = {};
  for (const k of LEAD_FIELDS) if (f.has(k)) row[k] = orNull(s(f, k));
  if (f.has("name")) row.name = s(f, "name");
  const { data: done, error } = await sb.from("leads").update(row).eq("id", id).select("id");
  if (error) back(`/leads/${id}?edit=1`, error.code === "23505" ? "Another lead already has this phone number" : error.message);
  if (!done?.length) back(`/leads/${id}`, NOT_YOURS);
  redirect(`/leads/${id}`);
}

export async function setStage(id: number, stage: string) {
  const me = await requireStaff();
  const sb = await db();
  const { data: old } = await sb.from("leads").select("stage").eq("id", id).single();
  if (stage === "trash" || old?.stage === "trash") {
    const { error } = await sb.rpc("move_trash", { p_lead: id, p_stage: stage });
    if (error) return { error: error.message };
    revalidatePath("/", "layout");
    return { ok: true };
  }
  const { data: done, error } = await sb.from("leads").update({ stage, ...(["won", "lost", "not_qualified", "trash"].includes(stage) ? { next_action_at: null } : {}) }).eq("id", id).select("id");
  if (error) return { error: error.message };
  if (!done?.length) return { error: NOT_YOURS };
  await sb.from("activities").insert({ lead_id: id, user_id: me.id, kind: "stage", note: `${old?.stage ?? ""} → ${stage}` });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function setStageForm(f: FormData) {
  const id = Number(s(f, "lead_id"));
  const r = await setStage(id, s(f, "stage"));
  if ("error" in r) back(`/leads/${id}`, r.error);
  redirect(`/leads/${id}`);
}

export async function reassign(f: FormData) {
  await requireAdmin();
  const sb = await db();
  const id = Number(s(f, "lead_id"));
  const { error } = await sb.from("leads").update({ owner_id: orNull(s(f, "owner_id")) }).eq("id", id);
  if (error) back(`/leads/${id}`, error.message);
  revalidatePath("/", "layout");
  redirect(s(f, "return") || `/leads/${id}`);
}

export async function deleteLead(f: FormData) {
  await requireAdmin();
  const sb = await db();
  const { error } = await sb.from("leads").delete().eq("id", Number(s(f, "lead_id")));
  if (error) back(`/leads/${s(f, "lead_id")}`, error.message);
  redirect("/leads");
}

// ---- clients ------------------------------------------------------------------

// Client record before the money is in: for the contract and the invoice. It counts as a client once a payment proof is added.
export async function prepareClient(f: FormData) {
  await requireStaff();
  const sb = await db();
  const id = Number(s(f, "lead_id"));
  const { data: l } = await sb.from("leads").select("plan_interest").eq("id", id).maybeSingle();
  const plan = PLANS.find((p) => p.name.toLowerCase() === (l?.plan_interest ?? "").toLowerCase());
  const { data, error } = await sb.rpc("client_from_lead", { p_lead: id, p_plan: plan?.name ?? null, p_monthly: plan?.monthly || null, p_setup: plan ? plan.setup : null });
  if (error) back(`/leads/${id}`, error.message);
  revalidatePath("/", "layout");
  redirect(`/clients/${data}?edit=1`);
}

// ---- payments ------------------------------------------------------------------

const KINDS: [string, string, (b: Uint8Array) => boolean][] = [
  ["image/jpeg", "jpg", (b) => b[0] === 0xff && b[1] === 0xd8],
  ["image/png", "png", (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ["image/webp", "webp", (b) => String.fromCharCode(...b.slice(8, 12)) === "WEBP"],
  ["application/pdf", "pdf", (b) => String.fromCharCode(...b.slice(0, 4)) === "%PDF"],
];

async function savePayment(f: FormData, to: { lead?: number; client?: number }): Promise<{ error?: string; clientId?: number }> {
  const me = await requireStaff();
  const file = f.get("proof");
  if (!(file instanceof File) || !file.size) return { error: "Add the payment screenshot or receipt" };
  if (file.size > 4 * 1024 * 1024) return { error: "The file is over 4 MB. Send a screenshot instead" };
  const amount = num(s(f, "amount"));
  if (!amount || !(amount > 0)) return { error: "Enter the amount paid" };
  const method = s(f, "method");
  if (!PAY_METHODS.includes(method)) return { error: "Pick how they paid" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = KINDS.find(([, , is]) => is(bytes));
  if (!kind) return { error: "Use a photo, a screenshot or a PDF" };
  const sb = await db();
  const path = `${me.id}/${randomUUID()}.${kind[1]}`;
  const up = await sb.storage.from("payment-proofs").upload(path, bytes, { contentType: kind[0] });
  if (up.error) return { error: "The proof file did not upload. Try again" };
  const plan = PLANS.find((p) => p.name === s(f, "plan"));
  const { data, error } = await sb.rpc("add_payment", {
    p_lead: to.lead ?? null, p_client: to.client ?? null, p_invoice: Number(s(f, "invoice_id")) || null, p_amount: amount, p_method: method,
    p_paid_on: s(f, "paid_on") || null, p_reference: s(f, "reference"), p_path: path, p_name: file.name.slice(0, 120),
    p_hash: createHash("sha256").update(bytes).digest("hex"),
    p_plan: plan?.name ?? null, p_monthly: num(s(f, "monthly_fee")), p_setup: num(s(f, "setup_fee")),
  });
  if (error) return { error: error.message };
  const { data: row } = await sb.from("payments").select("client_id").eq("id", data).single();
  revalidatePath("/", "layout");
  return { clientId: row?.client_id ?? undefined };
}

export async function addPayment(f: FormData) {
  const lead = Number(s(f, "lead_id")) || undefined, client = Number(s(f, "client_id")) || undefined;
  const r = await savePayment(f, { lead, client });
  if (r.error) back(client ? `/clients/${client}` : `/leads/${lead}?pay=1`, r.error);
  redirect(`/clients/${r.clientId ?? client}?ok=${lead ? "client" : "payment"}`);
}

export async function reviewPayment(f: FormData) {
  await requireAdmin();
  const sb = await db();
  const ok = s(f, "decision") === "ok";
  const { error } = await sb.rpc("review_payment", { p_id: Number(s(f, "payment_id")), p_ok: ok, p_reason: s(f, "reason") || null });
  if (error) back("/payments", error.message);
  revalidatePath("/", "layout");
  redirect(s(f, "return") || "/payments");
}

const CLIENT_FIELDS = ["business_name", "contact_name", "contact_title", "phone", "email", "address", "city", "industry", "ntn", "plan", "currency", "start_date", "status", "notes"];

export async function saveClient(f: FormData) {
  const me = await requireStaff();
  const sb = await db();
  const id = s(f, "client_id");
  const row: Record<string, unknown> = {};
  for (const k of CLIENT_FIELDS) if (f.has(k)) row[k] = orNull(s(f, k));
  row.monthly_fee = num(s(f, "monthly_fee"));
  row.setup_fee = num(s(f, "setup_fee"));
  if (!row.business_name) back(id ? `/clients/${id}?edit=1` : "/clients/new", "Business name is needed");
  if (id) {
    const { error } = await sb.from("clients").update(row).eq("id", Number(id));
    if (error) back(`/clients/${id}?edit=1`, error.message);
    redirect(`/clients/${id}`);
  }
  row.owner_id = me.id;
  row.status = "awaiting_payment"; // turns into a client when the payment proof is added
  const { data, error } = await sb.from("clients").insert(row).select("id").single();
  if (error) back("/clients/new", error.message);
  redirect(`/clients/${data!.id}`);
}

// ---- contracts ------------------------------------------------------------------

function fill(body: string, vars: Record<string, string>) {
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k) => (k in vars ? vars[k] : `{{${k}}}`));
}

export async function createContract(f: FormData) {
  const me = await requireStaff();
  const sb = await db();
  const clientId = Number(s(f, "client_id"));
  const { data: c } = await sb.from("clients").select("*").eq("id", clientId).single();
  const { data: t } = await sb.from("templates").select("*").eq("id", Number(s(f, "template_id"))).single();
  if (!c || !t) back(`/clients/${clientId}`, "Pick a contract template");
  const { data: row, error } = await sb.from("contracts")
    .insert({ client_id: clientId, template_id: t!.id, title: `${t!.name.replace(/\s*\(.*\)$/, "")}: ${c!.business_name}`, body: "", created_by: me.id })
    .select("id,number").single();
  if (error) back(`/clients/${clientId}`, error.message);
  const today = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  const vars: Record<string, string> = {
    contract_number: row!.number, today, business_name: c!.business_name ?? "", contact_name: c!.contact_name ?? "",
    contact_title: c!.contact_title ?? "", phone: c!.phone ?? "", email: c!.email ?? "", address: c!.address ?? "", city: c!.city ?? "",
    industry: c!.industry ?? "", ntn: c!.ntn ?? "", plan: c!.plan ?? "", currency: c!.currency ?? "PKR",
    monthly_fee: c!.monthly_fee != null ? Number(c!.monthly_fee).toLocaleString("en-PK") : "",
    setup_fee: c!.setup_fee != null ? Number(c!.setup_fee).toLocaleString("en-PK") : "",
    start_date: c!.start_date ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date(c!.start_date)) : "",
    client_code: c!.code ?? "", rep_name: me.name,
  };
  await sb.from("contracts").update({ body: fill(t!.body, vars) }).eq("id", row!.id);
  redirect(`/contracts/${row!.id}`);
}

export async function saveContract(f: FormData) {
  await requireStaff();
  const sb = await db();
  const id = Number(s(f, "contract_id"));
  const row: Record<string, unknown> = {};
  if (f.has("title")) row.title = s(f, "title");
  if (f.has("body")) row.body = s(f, "body");
  if (f.has("status")) {
    row.status = s(f, "status");
    if (row.status === "signed") row.signed_at = new Date().toISOString().slice(0, 10);
  }
  const { error } = await sb.from("contracts").update(row).eq("id", id);
  if (error) back(`/contracts/${id}`, error.message);
  redirect(`/contracts/${id}`);
}

// ---- invoices ------------------------------------------------------------------

type Item = { description: string; qty: number; rate: number };
const totals = (items: Item[], taxRate: number) => {
  const subtotal = Math.round(items.reduce((a, i) => a + i.qty * i.rate, 0) * 100) / 100;
  const tax = Math.round(subtotal * taxRate) / 100;
  return { subtotal, tax, total: subtotal + tax };
};

export async function createInvoice(f: FormData) {
  const me = await requireStaff();
  const sb = await db();
  const clientId = Number(s(f, "client_id"));
  const { data: c } = await sb.from("clients").select("*").eq("id", clientId).single();
  if (!c) back(`/clients/${clientId}`, "Client not found");
  const { count } = await sb.from("invoices").select("id", { count: "exact", head: true }).eq("client_id", clientId);
  const month = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", month: "long", year: "numeric" }).format(new Date());
  const items: Item[] = [];
  if (c!.monthly_fee) items.push({ description: `${c!.plan ?? "AI receptionist"} plan, ${month}`, qty: 1, rate: Number(c!.monthly_fee) });
  if (!count && c!.setup_fee) items.push({ description: "One-time setup", qty: 1, rate: Number(c!.setup_fee) });
  if (!items.length) items.push({ description: "", qty: 1, rate: 0 });
  const { data: tpl } = await sb.from("templates").select("body").eq("kind", "invoice").eq("is_default", true).limit(1).maybeSingle();
  const pkDate = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date(ms));
  const due = pkDate(Date.now() + 7 * 864e5);
  const { data, error } = await sb.from("invoices").insert({
    client_id: clientId, issue_date: pkDate(Date.now()), items, ...totals(items, 0), currency: c!.currency ?? "PKR", due_date: due, notes: tpl?.body ?? null, created_by: me.id,
  }).select("id").single();
  if (error) back(`/clients/${clientId}`, error.message);
  redirect(`/invoices/${data!.id}?edit=1`);
}

export async function saveInvoice(f: FormData) {
  await requireStaff();
  const sb = await db();
  const id = Number(s(f, "invoice_id"));
  const d = f.getAll("item_desc").map(String), q = f.getAll("item_qty").map(String), r = f.getAll("item_rate").map(String);
  const items: Item[] = d.map((desc, i) => ({ description: desc.trim(), qty: Number(q[i] || 0), rate: Number((r[i] || "0").replace(/,/g, "")) }))
    .filter((i) => i.description || i.rate);
  const taxRate = Number(s(f, "tax_rate") || 0);
  const { error } = await sb.from("invoices").update({
    items, tax_rate: taxRate, ...totals(items, taxRate), issue_date: s(f, "issue_date") || undefined,
    due_date: orNull(s(f, "due_date")), notes: orNull(s(f, "notes")),
  }).eq("id", id);
  if (error) back(`/invoices/${id}?edit=1`, error.message);
  redirect(`/invoices/${id}`);
}

export async function setInvoiceStatus(f: FormData) {
  await requireStaff();
  const sb = await db();
  const id = Number(s(f, "invoice_id"));
  const status = s(f, "status");
  const { error } = await sb.from("invoices").update({ status, paid_at: status === "paid" ? new Date().toISOString().slice(0, 10) : null }).eq("id", id);
  if (error) back(`/invoices/${id}`, error.message);
  redirect(`/invoices/${id}`);
}

// ---- team and settings (admin) ------------------------------------------------------

export async function addUser(f: FormData) {
  await requireAdmin();
  const sb = await db();
  const { error } = await sb.rpc("admin_create_user", {
    p_email: s(f, "email"), p_password: s(f, "password"), p_name: s(f, "name"), p_role: s(f, "role") || "rep", p_phone: orNull(s(f, "phone")),
  });
  if (error) back("/team", error.message.includes("duplicate") ? "That email already has a login" : error.message);
  revalidatePath("/team");
  redirect("/team?ok=added");
}

export async function updateUser(f: FormData) {
  await requireAdmin();
  const sb = await db();
  const id = s(f, "user_id");
  const row: Record<string, unknown> = {};
  if (f.has("active")) row.active = s(f, "active") === "1";
  if (f.has("role")) row.role = s(f, "role");
  if (f.has("name")) row.name = s(f, "name");
  if (f.has("call_target")) row.call_target = Math.min(500, Math.max(0, Math.round(num(s(f, "call_target")) ?? 0)));
  const { error } = await sb.from("profiles").update(row).eq("id", id);
  if (error) back("/team", error.message);
  if (s(f, "password")) {
    const { error: e2 } = await sb.rpc("admin_set_password", { p_user: id, p_password: s(f, "password") });
    if (e2) back("/team", e2.message);
  }
  revalidatePath("/team");
  redirect("/team?ok=saved");
}

// Lost or new phone: the person links a phone again at the next sign-in.
export async function resetPhone(f: FormData) {
  await requireAdmin();
  const sb = await db();
  const { error } = await sb.rpc("admin_reset_phone", { p_user: s(f, "user_id") });
  if (error) back("/team", error.message);
  redirect("/team?ok=phone");
}

export async function saveTemplate(f: FormData) {
  await requireAdmin();
  const sb = await db();
  const id = s(f, "template_id");
  const row = { kind: s(f, "kind"), name: s(f, "name"), body: s(f, "body"), is_default: s(f, "is_default") === "1", updated_at: new Date().toISOString() };
  if (!row.name || !row.body) back("/settings", "Name and text are needed");
  if (row.is_default) await sb.from("templates").update({ is_default: false }).eq("kind", row.kind);
  const { error } = id ? await sb.from("templates").update(row).eq("id", Number(id)) : await sb.from("templates").insert(row);
  if (error) back("/settings", error.message);
  redirect("/settings?ok=saved");
}

export async function deleteTemplate(f: FormData) {
  await requireAdmin();
  const sb = await db();
  await sb.from("templates").delete().eq("id", Number(s(f, "template_id")));
  redirect("/settings");
}

export async function bulkReassign(f: FormData) {
  await requireAdmin();
  const sb = await db();
  const from = s(f, "from"), to = s(f, "to");
  if (!from || !to || from === to) back("/dashboard", "Pick two different people");
  const { error } = await sb.from("leads").update({ owner_id: to === "free" ? null : to }).eq("owner_id", from).in("stage", OPEN_STAGES);
  if (error) back("/dashboard", error.message);
  revalidatePath("/", "layout");
  redirect("/dashboard?ok=moved");
}

// One "ad set id = name" per line, so the dashboard shows names instead of Meta's numbers.
export async function saveAdNames(f: FormData) {
  await requireAdmin();
  const sb = await db();
  const value = Object.fromEntries(s(f, "names").split("\n").map((l) => l.split("=").map((x) => x.trim())).filter((x) => x.length > 1 && x[0] && x[1]).map((x) => [x[0], x.slice(1).join("=")]));
  const { error } = await sb.from("settings").upsert({ key: "ad_names", value });
  if (error) back("/settings", error.message);
  redirect("/settings?ok=saved");
}

export async function saveCompany(f: FormData) {
  await requireAdmin();
  const sb = await db();
  const value = Object.fromEntries(["name", "address", "email", "phone", "website", "ntn"].map((k) => [k, s(f, k)]));
  const { error } = await sb.from("settings").upsert({ key: "company", value });
  if (error) back("/settings", error.message);
  redirect("/settings?ok=saved");
}
