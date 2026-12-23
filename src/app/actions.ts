"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { RESULTS, PLANS } from "@/lib/fmt";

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
  if (error) back("/login", "Wrong email or password");
  redirect("/");
}

export async function signOut() {
  const sb = await db();
  await sb.auth.signOut();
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
  const closed = ["won", "lost", "not_qualified"].includes(stage);
  const next = closed ? null : pkTime(s(f, "next_at"));
  if (!closed && !next) back(ret, "Pick the next call date");
  if (next && new Date(next).getTime() < Date.now() - 5 * 60000) back(ret, "The next call date is in the past");
  const { error } = await sb.rpc("log_call", {
    p_lead: id, p_result: result, p_note: s(f, "note"), p_next: next, p_stage: stage, p_lost_reason: s(f, "lost_reason") || null,
  });
  if (error) back(ret, error.message);
  revalidatePath("/", "layout");
  if (stage === "won") redirect(`/leads/${id}?won=1`);
  redirect(ret);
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
  const { error } = await sb.from("leads").update(row).eq("id", id);
  if (error) back(`/leads/${id}?edit=1`, error.code === "23505" ? "Another lead already has this phone number" : error.message);
  redirect(`/leads/${id}`);
}

export async function setStage(id: number, stage: string) {
  const me = await requireStaff();
  const sb = await db();
  const { data: old } = await sb.from("leads").select("stage").eq("id", id).single();
  const { error } = await sb.from("leads").update({ stage, ...(["won", "lost", "not_qualified"].includes(stage) ? { next_action_at: null } : {}) }).eq("id", id);
  if (error) return { error: error.message };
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

export async function convertToClient(f: FormData) {
  await requireStaff();
  const sb = await db();
  const id = Number(s(f, "lead_id"));
  const { data: existing } = await sb.from("clients").select("id").eq("lead_id", id).maybeSingle();
  if (existing) redirect(`/clients/${existing.id}`);
  const { data: l, error: e1 } = await sb.from("leads").select("*").eq("id", id).single();
  if (e1 || !l) back(`/leads/${id}`, "Lead not found");
  const plan = PLANS.find((p) => p.name.toLowerCase() === (l!.plan_interest ?? "").toLowerCase());
  const { data, error } = await sb.from("clients").insert({
    lead_id: id, business_name: l!.business_name || l!.name, contact_name: l!.name, phone: l!.phone, email: l!.email,
    address: l!.address, city: l!.city, industry: l!.industry, owner_id: l!.owner_id,
    plan: plan?.name ?? null, monthly_fee: plan?.monthly ?? null, setup_fee: plan?.setup ?? null,
    start_date: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date()),
  }).select("id").single();
  if (error) back(`/leads/${id}`, error.message);
  if (l!.stage !== "won") await sb.from("leads").update({ stage: "won", next_action_at: null }).eq("id", id);
  revalidatePath("/", "layout");
  redirect(`/clients/${data!.id}?edit=1`);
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
  const { error } = await sb.from("profiles").update(row).eq("id", id);
  if (error) back("/team", error.message);
  if (s(f, "password")) {
    const { error: e2 } = await sb.rpc("admin_set_password", { p_user: id, p_password: s(f, "password") });
    if (e2) back("/team", e2.message);
  }
  revalidatePath("/team");
  redirect("/team?ok=saved");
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
  if (!from || !to || from === to) back("/dashboard", "Pick two different reps");
  const { error } = await sb.from("leads").update({ owner_id: to }).eq("owner_id", from).in("stage", ["new", "contacted", "follow_up", "qualified", "demo", "proposal"]);
  if (error) back("/dashboard", error.message);
  revalidatePath("/", "layout");
  redirect("/dashboard?ok=moved");
}


export async function saveCompany(f: FormData) {
  await requireAdmin();
  const sb = await db();
  const value = Object.fromEntries(["name", "address", "email", "phone", "website", "ntn"].map((k) => [k, s(f, k)]));
  const { error } = await sb.from("settings").upsert({ key: "company", value });
  if (error) back("/settings", error.message);
  redirect("/settings?ok=saved");
}
