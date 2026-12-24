-- Round 2: payment proof before a client, automatic lead intake, admin dashboard and rep numbers.

-- profiles: who gets new leads, and the daily call target ------------------------------------------
alter table profiles add column takes_leads boolean not null default true;
alter table profiles add column call_target int not null default 60;

-- leads: where they came from and what the AI call said ---------------------------------------------
alter table leads
  add column ext_id text,                 -- lead_id of the website form
  add column ad_set text,                 -- utm_term (Meta ad set id)
  add column ad text,                     -- utm_content
  add column form_count int not null default 0,
  add column last_form_at timestamptz,
  add column ai_verdict text,             -- booked, hot, callback, not_interested, not_qualified, ...
  add column ai_callback text,            -- time agreed on the AI call, in the lead's words
  add column ai_called_at timestamptz,
  add column ai_recording text,
  add column first_call_at timestamptz;   -- first call by a person
create index leads_ext_idx on leads(ext_id) where ext_id is not null;
create index leads_created_idx on leads(created_at);
create index activities_kind_idx on activities(kind, created_at);
update leads l set first_call_at = (select min(created_at) from activities a where a.lead_id = l.id and a.kind = 'call') where calls_count > 0;

-- clients: awaiting_payment until a proof is in ------------------------------------------------------
alter table clients add column became_client_at timestamptz;
update clients set became_client_at = created_at where status <> 'awaiting_payment';

create table payments (
  id bigint generated always as identity primary key,
  lead_id bigint references leads(id) on delete set null,
  client_id bigint references clients(id) on delete cascade,
  invoice_id bigint references invoices(id) on delete set null,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'PKR',
  method text not null,
  paid_on date not null,
  reference text,
  proof_path text not null,
  proof_name text,
  proof_hash text not null,
  status text not null default 'pending' check (status in ('pending','verified','rejected')),
  reject_reason text,
  uploaded_by uuid references profiles(id),
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index payments_proof_uniq on payments(proof_hash) where status <> 'rejected';
create index payments_client_idx on payments(client_id);
create index payments_lead_idx on payments(lead_id);
create index payments_status_idx on payments(status, paid_on);
alter table payments enable row level security;
-- Read only from the app. Every write goes through add_payment and review_payment.
create policy pay_sel on payments for select using (
  is_admin() or (is_staff() and (uploaded_by = auth.uid()
    or exists (select 1 from clients c where c.id = client_id and c.owner_id = auth.uid())
    or exists (select 1 from leads l where l.id = lead_id and l.owner_id = auth.uid()))));

create or replace function has_payment(p_lead bigint, p_client bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from payments where status <> 'rejected'
    and ((p_lead is not null and lead_id = p_lead) or (p_client is not null and client_id = p_client)))
$$;

-- proof files ----------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;
create policy proofs_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and public.is_staff() and (storage.foldername(name))[1] = auth.uid()::text);
create policy proofs_sel on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and exists (select 1 from public.payments p where p.proof_path = name));

-- rules: nobody becomes Won or a client without a payment proof ---------------------------------------
create or replace function next_rep(exclude uuid default null) returns uuid language plpgsql security definer set search_path = public as $$
declare r uuid;
begin
  select id into r from profiles
   where role = 'rep' and active and takes_leads and (exclude is null or id <> exclude)
   order by last_assigned_at nulls first, created_at
   limit 1 for update skip locked;
  if r is not null then update profiles set last_assigned_at = now() where id = r;
  elsif exclude is null then
    -- no rep takes leads right now: the admin gets them, so a lead is never left with nobody
    select id into r from profiles where role = 'admin' and active order by created_at limit 1;
  end if;
  return r;
end $$;

create or replace function leads_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
    if new.owner_id is null then
      if me_role() = 'rep' then new.owner_id := auth.uid();
      else new.owner_id := next_rep(); end if;
    end if;
    if new.owner_id is not null then new.assigned_at := now(); end if;
    if new.next_action_at is null and new.stage = 'new' then new.next_action_at := now(); end if;
    if new.stage = 'won' and auth.uid() is not null then raise exception 'Upload the payment proof first'; end if;
  else
    if new.owner_id is distinct from old.owner_id then
      if auth.uid() is not null and not is_admin() then
        raise exception 'Only the admin can move a lead to another rep';
      end if;
      new.assigned_at := now();
    end if;
    if new.stage = 'won' and old.stage <> 'won' and auth.uid() is not null and not has_payment(new.id, null) then
      raise exception 'Upload the payment proof first';
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;

create or replace function clients_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.status <> 'awaiting_payment'
     and (tg_op = 'INSERT' or old.status = 'awaiting_payment') and not has_payment(new.lead_id, new.id) then
    raise exception 'Upload the payment proof first';
  end if;
  if new.status = 'awaiting_payment' then new.became_client_at := null;
  elsif new.became_client_at is null then new.became_client_at := now(); end if;
  return new;
end $$;
create trigger clients_before before insert or update on clients for each row execute function clients_before();

create or replace function invoices_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'paid' and (tg_op = 'INSERT' or old.status <> 'paid') and auth.uid() is not null and not is_admin() then
    raise exception 'Add the payment proof. The invoice turns paid when the admin confirms it';
  end if;
  return new;
end $$;
create trigger invoices_before before insert or update on invoices for each row execute function invoices_before();

create or replace function log_call(p_lead bigint, p_result text, p_note text, p_next timestamptz, p_stage lead_stage, p_lost_reason text default null)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if p_stage not in ('won','lost','not_qualified') and p_next is null then
    raise exception 'Pick the next call date';
  end if;
  insert into activities(lead_id, user_id, kind, result, note, next_action_at)
  values (p_lead, auth.uid(), 'call', p_result, nullif(p_note,''), p_next);
  update leads set calls_count = calls_count + 1, last_contact_at = now(), last_result = p_result,
         first_call_at = coalesce(first_call_at, now()),
         stage = p_stage, next_action_at = case when p_stage in ('won','lost','not_qualified') then null else p_next end,
         lost_reason = case when p_stage in ('lost','not_qualified') then coalesce(nullif(p_lost_reason,''), lost_reason) else lost_reason end
   where id = p_lead;
  if not found then raise exception 'Lead not found'; end if;
end $$;

-- a lead becomes a client record; without a payment it waits as awaiting_payment
create or replace function client_from_lead(p_lead bigint, p_plan text default null, p_monthly numeric default null, p_setup numeric default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare l leads; cid bigint;
begin
  select * into l from leads where id = p_lead for update;
  if l.id is null or not (is_admin() or (is_staff() and l.owner_id = auth.uid())) then raise exception 'Lead not found'; end if;
  select id into cid from clients where lead_id = p_lead limit 1;
  if cid is null then
    insert into clients(lead_id, business_name, contact_name, phone, email, address, city, industry, owner_id, plan, monthly_fee, setup_fee, start_date, status)
    values (l.id, coalesce(nullif(l.business_name,''), l.name), l.name, l.phone, l.email, l.address, l.city, l.industry, coalesce(l.owner_id, auth.uid()),
      coalesce(p_plan, l.plan_interest), p_monthly, p_setup, (now() at time zone 'Asia/Karachi')::date, 'awaiting_payment')
    returning id into cid;
    if l.stage in ('new','contacted','follow_up','qualified','demo') then
      update leads set stage = 'proposal' where id = l.id;
      insert into activities(lead_id, user_id, kind, note) values (l.id, auth.uid(), 'stage', l.stage || ' → proposal');
    end if;
  end if;
  return cid;
end $$;

create or replace function add_payment(p_lead bigint, p_client bigint, p_invoice bigint, p_amount numeric, p_method text, p_paid_on date,
  p_reference text, p_path text, p_name text, p_hash text, p_plan text default null, p_monthly numeric default null, p_setup numeric default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare cid bigint := p_client; c clients; pid bigint; adm boolean := is_admin();
begin
  if not is_staff() then raise exception 'Sign in first'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter the amount paid'; end if;
  if p_paid_on is null or p_paid_on > (now() at time zone 'Asia/Karachi')::date then raise exception 'Check the payment date'; end if;
  if split_part(p_path, '/', 1) <> auth.uid()::text
     or not exists (select 1 from storage.objects where bucket_id = 'payment-proofs' and name = p_path) then
    raise exception 'The proof file did not upload. Try again';
  end if;
  if exists (select 1 from payments where proof_hash = p_hash and status <> 'rejected') then
    raise exception 'This screenshot was already used for another payment';
  end if;
  if cid is null then cid := client_from_lead(p_lead, p_plan, p_monthly, p_setup); end if;
  select * into c from clients where id = cid for update;
  if c.id is null or not (adm or c.owner_id = auth.uid()) then raise exception 'Client not found'; end if;
  if p_invoice is not null and not exists (select 1 from invoices where id = p_invoice and client_id = cid) then raise exception 'Invoice not found'; end if;

  insert into payments(lead_id, client_id, invoice_id, amount, currency, method, paid_on, reference, proof_path, proof_name, proof_hash, status, uploaded_by, reviewed_by, reviewed_at)
  values (c.lead_id, cid, p_invoice, p_amount, c.currency, p_method, p_paid_on, nullif(p_reference,''), p_path, p_name, p_hash,
    case when adm then 'verified' else 'pending' end, auth.uid(), case when adm then auth.uid() end, case when adm then now() end)
  returning id into pid;
  if c.status = 'awaiting_payment' then
    update clients set status = 'onboarding', plan = coalesce(p_plan, plan), monthly_fee = coalesce(p_monthly, monthly_fee), setup_fee = coalesce(p_setup, setup_fee) where id = cid;
  end if;
  if c.lead_id is not null then
    update leads set stage = 'won', next_action_at = null where id = c.lead_id and stage <> 'won';
    insert into activities(lead_id, user_id, kind, note)
    values (c.lead_id, auth.uid(), 'payment', c.currency || ' ' || trim(to_char(p_amount, 'FM999,999,999,990')) || ' by ' || p_method || case when adm then ', confirmed' else ', waiting for admin check' end);
  end if;
  if adm then perform settle_invoice(p_invoice); end if;
  return pid;
end $$;

create or replace function settle_invoice(p_invoice bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  update invoices i set status = 'paid', paid_at = (select max(paid_on) from payments where invoice_id = i.id and status = 'verified')
   where i.id = p_invoice and i.status <> 'paid'
     and (select coalesce(sum(amount), 0) from payments where invoice_id = i.id and status = 'verified') >= i.total;
end $$;

create or replace function review_payment(p_id bigint, p_ok boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p payments;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  select * into p from payments where id = p_id for update;
  if p.id is null then raise exception 'Payment not found'; end if;
  if p.status <> 'pending' then raise exception 'This payment was already checked'; end if;
  update payments set status = case when p_ok then 'verified' else 'rejected' end, reject_reason = case when p_ok then null else nullif(p_reason,'') end,
         reviewed_by = auth.uid(), reviewed_at = now() where id = p_id;
  if p_ok then
    perform settle_invoice(p.invoice_id);
  elsif not has_payment(p.lead_id, p.client_id) then
    update clients set status = 'awaiting_payment' where id = p.client_id;
    update leads set stage = 'proposal', next_action_at = now() where id = p.lead_id and stage = 'won';
  end if;
  if p.lead_id is not null then
    insert into activities(lead_id, user_id, kind, note)
    values (p.lead_id, auth.uid(), 'payment', case when p_ok then 'Payment confirmed' else 'Payment proof rejected' || coalesce(': ' || nullif(p_reason,''), '') end);
  end if;
end $$;

-- lead intake: website forms and AI call results --------------------------------------------------------
create schema if not exists private;
create table private.intake_keys (name text primary key, key_hash text not null, active boolean not null default true, last_used_at timestamptz);

create or replace function intake(p_key text, p_kind text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  src text; l leads; v_phone text; v_norm text; v_ext text := nullif(trim(p->>'lead_id'), '');
  biz text; lines text; verdict text := lower(coalesce(p->>'disposition', '')); st text := lower(coalesce(p->>'call_status', ''));
  answered boolean;
begin
  update private.intake_keys set last_used_at = now()
   where active and key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'utf8')), 'hex') returning name into src;
  if src is null then return jsonb_build_object('ok', false, 'why', 'bad key'); end if;

  if p_kind = 'lead' then
    v_phone := nullif(trim(p->>'phone'), '');
    v_norm := nullif(right(regexp_replace(coalesce(v_phone, ''), '\D', '', 'g'), 10), '');
    if v_norm is null then return jsonb_build_object('ok', false, 'why', 'no phone'); end if;
    biz := nullif(trim(p->>'business'), '');
    perform pg_advisory_xact_lock(hashtext('lead:' || v_norm));
    select * into l from leads where phone_norm = v_norm;
    if l.id is not null and v_ext is not null and l.ext_id = v_ext then
      return jsonb_build_object('ok', true, 'lead', l.id, 'duplicate', true);
    end if;
    if l.id is null then
      insert into leads(name, phone, business_name, website, industry, email, city, source, campaign, ad_set, ad, form_answer, ext_id, form_count, last_form_at, next_action_at)
      values (coalesce(nullif(trim(p->>'name'), ''), 'No name'), v_phone, biz, case when biz ~* '^\S+\.[a-z]{2,}(/\S*)?$' then biz end, nullif(p->>'industry', ''),
        nullif(p->>'email', ''), nullif(p->>'city', ''), coalesce(nullif(p->>'source', ''), 'Website form'), nullif(p->>'campaign', ''), nullif(p->>'ad_set', ''), nullif(p->>'ad', ''),
        nullif(p->>'form_answer', ''), v_ext, 1, now(),
        -- the AI is on the phone with them right now: the rep's turn starts when that result lands, or after 10 minutes
        case when (p->>'ai_calling') = 'true' then now() + interval '10 minutes' else now() end)
      returning * into l;
      return jsonb_build_object('ok', true, 'lead', l.id, 'new', true);
    end if;
    update leads set form_count = form_count + 1, last_form_at = now(), ext_id = coalesce(v_ext, ext_id),
      business_name = coalesce(business_name, biz), industry = coalesce(industry, nullif(p->>'industry', '')),
      form_answer = coalesce(nullif(p->>'form_answer', ''), form_answer), campaign = coalesce(campaign, nullif(p->>'campaign', '')),
      ad_set = coalesce(ad_set, nullif(p->>'ad_set', '')), ad = coalesce(ad, nullif(p->>'ad', '')),
      stage = case when stage = 'lost' then 'follow_up' else stage end,
      next_action_at = case when stage in ('won', 'not_qualified') then next_action_at else now() end
     where id = l.id;
    insert into activities(lead_id, kind, note) values (l.id, 'form', concat_ws('. ', 'Filled the form again (' || coalesce(nullif(p->>'source', ''), 'website') || ')',
      nullif(p->>'form_answer', ''), biz));
    return jsonb_build_object('ok', true, 'lead', l.id, 'new', false);
  end if;

  if p_kind = 'call' then
    if v_ext is not null then select * into l from leads where ext_id = v_ext; end if;
    if l.id is null and nullif(p->>'phone', '') is not null then
      select * into l from leads where phone_norm = right(regexp_replace(p->>'phone', '\D', '', 'g'), 10);
    end if;
    if l.id is null then return jsonb_build_object('ok', false, 'why', 'lead not found'); end if;
    answered := st not in ('no-answer', 'busy', 'failed') and verdict <> 'voicemail';
    lines := concat_ws(E'\n', nullif(p->>'summary', ''), 'Callback: ' || nullif(p->>'callback', ''), 'Questions: ' || nullif(p->>'questions', ''),
      'Price reaction: ' || nullif(p->>'price_reaction', ''), 'Recording: ' || nullif(p->>'recording', ''));
    insert into activities(lead_id, kind, result, note) values (l.id, 'ai_call', case when answered then coalesce(nullif(verdict, ''), 'answered') else 'no_answer' end, nullif(lines, ''));
    update leads set ai_called_at = now(),
      ai_verdict = case when answered then coalesce(nullif(verdict, ''), ai_verdict, 'answered') else coalesce(ai_verdict, 'no_answer') end,
      ai_summary = coalesce(nullif(p->>'summary', ''), ai_summary), ai_callback = coalesce(nullif(p->>'callback', ''), ai_callback),
      ai_recording = coalesce(nullif(p->>'recording', ''), ai_recording),
      stage = case when verdict = 'opt_out' and stage <> 'won' then 'lost' else stage end,
      lost_reason = case when verdict = 'opt_out' and stage <> 'won' then 'Asked not to be called' else lost_reason end,
      next_action_at = case when verdict = 'opt_out' then null when stage = 'new' and next_action_at > now() then now() else next_action_at end
     where id = l.id;
    return jsonb_build_object('ok', true, 'lead', l.id);
  end if;
  return jsonb_build_object('ok', false, 'why', 'unknown kind');
end $$;

create or replace function intake_status() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return jsonb_build_object(
    'connected_at', (select max(last_used_at) from private.intake_keys where active),
    'last_form', (select max(last_form_at) from leads), 'last_ai_call', (select max(ai_called_at) from leads),
    'forms_24h', (select count(*) from leads where last_form_at > now() - interval '24 hours'));
end $$;

-- admin dashboard: everything counted in the database (the API returns at most 1,000 rows) --------------------
create or replace function admin_dashboard(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  n int := least(greatest(p_days, 1), 365);
  today date := (now() at time zone 'Asia/Karachi')::date;
  d0 date := today - (n - 1); dp date := d0 - n;
  t0 timestamptz := d0::timestamp at time zone 'Asia/Karachi';
  tp timestamptz := dp::timestamp at time zone 'Asia/Karachi';
  tt timestamptz := today::timestamp at time zone 'Asia/Karachi';
  open_s lead_stage[] := array['new','contacted','follow_up','qualified','demo','proposal']::lead_stage[];
  reach text[] := array['interested','demo_booked','proposal_sent','won','not_interested','not_qualified'];
  r jsonb;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  with
  calls as (select a.lead_id, a.user_id, a.result, a.created_at from activities a where a.kind = 'call' and a.created_at >= tp),
  coh as ( -- leads that came in during the period, and how far each one got
    select l.*, coalesce(b.reached, false) or l.stage in ('qualified','demo','proposal','won') reached,
      coalesce(b.qual, false) or l.stage in ('qualified','demo','proposal','won') qual,
      coalesce(b.prop, false) or l.stage in ('proposal','won') prop,
      coalesce((select sum(p.amount) from payments p where p.lead_id = l.id and p.status = 'verified' and p.currency = 'PKR'), 0) cash
    from leads l
    left join lateral (select bool_or(result = any(reach)) reached, bool_or(result in ('interested','demo_booked','proposal_sent','won')) qual,
      bool_or(result in ('proposal_sent','won')) prop from activities where lead_id = l.id and kind = 'call') b on true
    where l.created_at >= t0),
  money as (select * from payments where currency = 'PKR' and paid_on >= dp and status <> 'rejected')
  select jsonb_build_object(
    'days', n, 'from', d0, 'to', today,
    'kpi', jsonb_build_object(
      'leads', (select count(*) from coh), 'leads_prev', (select count(*) from leads where created_at >= tp and created_at < t0),
      'leads_today', (select count(*) from leads where created_at >= tt),
      'calls', (select count(*) from calls where created_at >= t0), 'calls_prev', (select count(*) from calls where created_at < t0),
      'calls_today', (select count(*) from calls where created_at >= tt),
      'reached', (select count(*) from calls where created_at >= t0 and result = any(reach)),
      'clients', (select count(*) from clients where became_client_at >= t0), 'clients_prev', (select count(*) from clients where became_client_at >= tp and became_client_at < t0),
      'cash', (select coalesce(sum(amount),0) from money where status = 'verified' and paid_on >= d0),
      'cash_prev', (select coalesce(sum(amount),0) from money where status = 'verified' and paid_on < d0),
      'pending_n', (select count(*) from payments where status = 'pending'), 'pending_sum', (select coalesce(sum(amount),0) from payments where status = 'pending' and currency = 'PKR'),
      'mrr', (select coalesce(sum(monthly_fee),0) from clients where status in ('onboarding','active') and currency = 'PKR'),
      'clients_live', (select count(*) from clients where status in ('onboarding','active')),
      'unpaid', (select coalesce(sum(total),0) from invoices where status = 'sent' and currency = 'PKR'),
      'awaiting', (select count(*) from clients where status = 'awaiting_payment'),
      'uncalled', (select count(*) from leads where stage = 'new' and calls_count = 0),
      'late', (select count(*) from leads where stage = any(open_s) and next_action_at < now() - interval '30 minutes'),
      'unowned', (select count(*) from leads where owner_id is null and stage = any(open_s)),
      'first_call_min', (select round((percentile_cont(0.5) within group (order by extract(epoch from first_call_at - created_at) / 60))::numeric) from coh where first_call_at is not null),
      'last_lead', (select max(created_at) from leads)),
    'daily', (select jsonb_agg(jsonb_build_object('d', g::date,
        'leads', (select count(*) from coh where created_at >= (g::timestamp at time zone 'Asia/Karachi') and created_at < ((g + interval '1 day')::timestamp at time zone 'Asia/Karachi')),
        'calls', (select count(*) from calls where created_at >= (g::timestamp at time zone 'Asia/Karachi') and created_at < ((g + interval '1 day')::timestamp at time zone 'Asia/Karachi')),
        'reached', (select count(*) from calls where result = any(reach) and created_at >= (g::timestamp at time zone 'Asia/Karachi') and created_at < ((g + interval '1 day')::timestamp at time zone 'Asia/Karachi')),
        'cash', (select coalesce(sum(amount),0) from money where status = 'verified' and paid_on = g::date)) order by g)
      from generate_series(d0::timestamp, today::timestamp, interval '1 day') g),
    'funnel', (select jsonb_build_object('leads', count(*), 'called', count(*) filter (where calls_count > 0), 'reached', count(*) filter (where reached),
        'qualified', count(*) filter (where qual), 'proposal', count(*) filter (where prop), 'client', count(*) filter (where stage = 'won')) from coh),
    'sources', (select coalesce(jsonb_agg(s order by s.leads desc), '[]') from (select source, count(*) leads, count(*) filter (where reached) reached,
        count(*) filter (where qual) qualified, count(*) filter (where stage = 'won') clients, sum(cash) cash from coh group by source order by 2 desc limit 12) s),
    'ads', (select coalesce(jsonb_agg(s order by s.leads desc), '[]') from (select campaign, ad_set, count(*) leads, count(*) filter (where qual) qualified,
        count(*) filter (where stage = 'not_qualified') junk, count(*) filter (where stage = 'won') clients, sum(cash) cash from coh
        where campaign is not null or ad_set is not null group by campaign, ad_set order by 3 desc limit 12) s),
    'industries', (select coalesce(jsonb_agg(s order by s.leads desc), '[]') from (select coalesce(nullif(industry,''),'Not given') industry, count(*) leads, count(*) filter (where qual) qualified,
        count(*) filter (where stage = 'won') clients from coh group by 1 order by 2 desc limit 8) s),
    'reps', (select coalesce(jsonb_agg(s order by s.cash desc, s.calls desc), '[]') from (select p.id, p.name, p.role, p.active, p.takes_leads, p.call_target target,
        (select count(*) from leads where owner_id = p.id and stage = any(open_s)) open,
        (select count(*) from leads where owner_id = p.id and stage = 'new' and calls_count = 0) uncalled,
        (select count(*) from leads where owner_id = p.id and stage = any(open_s) and next_action_at < now() - interval '30 minutes') late,
        (select count(*) from calls where user_id = p.id and created_at >= tt) calls_today,
        (select count(*) from calls where user_id = p.id and created_at >= t0) calls,
        (select count(*) from calls where user_id = p.id and created_at >= t0 and result = any(reach)) reached,
        (select round((percentile_cont(0.5) within group (order by extract(epoch from first_call_at - assigned_at) / 60))::numeric) from coh where owner_id = p.id and first_call_at >= assigned_at) first_call_min,
        (select count(*) from clients where owner_id = p.id and became_client_at >= t0) clients,
        (select coalesce(sum(m.amount),0) from money m join clients c on c.id = m.client_id where c.owner_id = p.id and m.status = 'verified' and m.paid_on >= d0) cash
        from profiles p where p.role = 'rep' or (p.role = 'admin' and exists (select 1 from leads where owner_id = p.id))) s),
    'stages', (select coalesce(jsonb_object_agg(stage, c), '{}') from (select stage, count(*) c from leads group by stage) s),
    'lost', (select coalesce(jsonb_agg(s order by s.n desc), '[]') from (select coalesce(nullif(lost_reason,''),'No reason given') reason, count(*) n from leads
        where stage in ('lost','not_qualified') and updated_at >= t0 group by 1 order by 2 desc limit 8) s),
    'plans', (select coalesce(jsonb_agg(s order by s.n desc), '[]') from (select coalesce(nullif(plan,''),'No plan set') plan, count(*) n, coalesce(sum(monthly_fee) filter (where currency = 'PKR'),0) mrr from clients
        where status in ('onboarding','active') group by 1) s)
  ) into r;
  return r;
end $$;

-- one rep's own numbers: the rep sees only their own, the admin can open anyone's
create or replace function rep_numbers(p_user uuid default auth.uid()) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Karachi')::date; m0 date := date_trunc('month', (now() at time zone 'Asia/Karachi'))::date;
  tt timestamptz := today::timestamp at time zone 'Asia/Karachi'; tm timestamptz := m0::timestamp at time zone 'Asia/Karachi';
  reach text[] := array['interested','demo_booked','proposal_sent','won','not_interested','not_qualified'];
begin
  if not is_staff() or (p_user <> auth.uid() and not is_admin()) then raise exception 'Not allowed'; end if;
  return jsonb_build_object(
    'name', (select name from profiles where id = p_user), 'target', (select call_target from profiles where id = p_user),
    'calls_today', (select count(*) from activities where user_id = p_user and kind = 'call' and created_at >= tt),
    'reached_today', (select count(*) from activities where user_id = p_user and kind = 'call' and created_at >= tt and result = any(reach)),
    'calls_month', (select count(*) from activities where user_id = p_user and kind = 'call' and created_at >= tm),
    'reached_month', (select count(*) from activities where user_id = p_user and kind = 'call' and created_at >= tm and result = any(reach)),
    'clients_month', (select count(*) from clients where owner_id = p_user and became_client_at >= tm),
    'cash_month', (select coalesce(sum(p.amount),0) from payments p join clients c on c.id = p.client_id where c.owner_id = p_user and p.status = 'verified' and p.currency = 'PKR' and p.paid_on >= m0),
    'late', (select count(*) from leads where owner_id = p_user and stage in ('new','contacted','follow_up','qualified','demo','proposal') and next_action_at < now() - interval '30 minutes'),
    'uncalled', (select count(*) from leads where owner_id = p_user and stage = 'new' and calls_count = 0),
    'stages', (select coalesce(jsonb_object_agg(stage, c), '{}') from (select stage, count(*) c from leads where owner_id = p_user group by stage) s),
    'daily', (select jsonb_agg(jsonb_build_object('d', g::date, 'calls', coalesce(x.calls,0), 'reached', coalesce(x.reached,0)) order by g)
      from generate_series((today - 13)::timestamp, today::timestamp, interval '1 day') g
      left join (select (created_at at time zone 'Asia/Karachi')::date as dy, count(*) as calls, count(*) filter (where result = any(reach)) as reached
        from activities where user_id = p_user and kind = 'call' and created_at >= tt - interval '13 days' group by 1) x on x.dy = g::date));
end $$;

-- reps no longer read their colleagues' emails and phones
alter policy p_sel on profiles using (id = auth.uid() or is_admin());

create or replace function backup_export() returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'profiles', (select coalesce(jsonb_agg(p), '[]') from profiles p),
    'leads', (select coalesce(jsonb_agg(l), '[]') from leads l),
    'activities', (select coalesce(jsonb_agg(a), '[]') from activities a),
    'clients', (select coalesce(jsonb_agg(c), '[]') from clients c),
    'contracts', (select coalesce(jsonb_agg(c), '[]') from contracts c),
    'invoices', (select coalesce(jsonb_agg(i), '[]') from invoices i),
    'payments', (select coalesce(jsonb_agg(p), '[]') from payments p),
    'templates', (select coalesce(jsonb_agg(t), '[]') from templates t),
    'settings', (select coalesce(jsonb_agg(s), '[]') from settings s));
end $$;

revoke execute on function next_rep(uuid), settle_invoice(bigint), has_payment(bigint,bigint) from public, anon, authenticated;
revoke execute on function client_from_lead(bigint,text,numeric,numeric), review_payment(bigint,boolean,text), admin_dashboard(int), rep_numbers(uuid), intake_status(),
  add_payment(bigint,bigint,bigint,numeric,text,date,text,text,text,text,text,numeric,numeric) from public, anon;
grant execute on function client_from_lead(bigint,text,numeric,numeric), review_payment(bigint,boolean,text), admin_dashboard(int), rep_numbers(uuid), intake_status(),
  add_payment(bigint,bigint,bigint,numeric,text,date,text,text,text,text,text,numeric,numeric) to authenticated;
revoke execute on function intake(text,text,jsonb) from public, authenticated;
grant execute on function intake(text,text,jsonb) to anon;

-- Trigger functions run on their own; nobody needs to call them directly.
revoke execute on function public.leads_before(), public.leads_after(), public.clients_before(), public.invoices_before(), public.on_auth_user() from public, anon, authenticated;
alter function public.number_docs() set search_path = public;
