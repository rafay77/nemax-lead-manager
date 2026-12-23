-- Nemax Lead Manager schema. Roles: admin, rep, pending (no access).
create extension if not exists pg_cron;

create type user_role as enum ('admin','rep','pending');
create type lead_stage as enum ('new','contacted','follow_up','qualified','not_qualified','demo','proposal','won','lost');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  email text,
  phone text,
  role user_role not null default 'pending',
  active boolean not null default true,
  last_assigned_at timestamptz,
  created_at timestamptz not null default now()
);

create table leads (
  id bigint generated always as identity primary key,
  name text not null default '',
  phone text,
  phone_norm text generated always as (nullif(right(regexp_replace(coalesce(phone,''),'\D','','g'),10),'')) stored,
  email text,
  business_name text,
  industry text,
  city text,
  address text,
  website text,
  source text not null default 'manual',        -- manual, pk-call form, meta ad, ai call, website...
  campaign text,
  form_answer text,
  ai_summary text,
  plan_interest text,
  notes text,
  stage lead_stage not null default 'new',
  lost_reason text,
  owner_id uuid references profiles(id),
  assigned_at timestamptz,
  pass_count int not null default 0,
  next_action_at timestamptz,
  last_contact_at timestamptz,
  last_result text,
  calls_count int not null default 0,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index leads_phone_uniq on leads(phone_norm) where phone_norm is not null;
create index leads_owner_idx on leads(owner_id, stage, next_action_at);
create index leads_stage_idx on leads(stage, created_at desc);

create table activities (
  id bigint generated always as identity primary key,
  lead_id bigint not null references leads(id) on delete cascade,
  user_id uuid references profiles(id),
  kind text not null,            -- call, note, stage, assign, create
  result text,
  note text,
  next_action_at timestamptz,
  created_at timestamptz not null default now()
);
create index activities_lead_idx on activities(lead_id, created_at desc);
create index activities_user_idx on activities(user_id, created_at desc);

create table clients (
  id bigint generated always as identity primary key,
  code text unique,
  lead_id bigint references leads(id) on delete set null,
  business_name text not null,
  contact_name text,
  contact_title text,
  phone text,
  email text,
  address text,
  city text,
  industry text,
  ntn text,
  plan text,
  monthly_fee numeric(12,2),
  setup_fee numeric(12,2),
  currency text not null default 'PKR',
  start_date date,
  status text not null default 'onboarding',  -- onboarding, active, paused, churned
  notes text,
  owner_id uuid references profiles(id),
  created_at timestamptz not null default now()
);
create sequence client_code_seq;

create table templates (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('contract','invoice')),
  name text not null,
  body text not null,
  is_default boolean not null default false,
  updated_at timestamptz not null default now()
);

create table contracts (
  id bigint generated always as identity primary key,
  number text unique,
  client_id bigint not null references clients(id) on delete cascade,
  template_id bigint references templates(id) on delete set null,
  title text not null,
  body text not null,
  status text not null default 'draft', -- draft, sent, signed, cancelled
  signed_at date,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create sequence contract_no_seq;

create table invoices (
  id bigint generated always as identity primary key,
  number text unique,
  client_id bigint not null references clients(id) on delete cascade,
  issue_date date not null default current_date,
  due_date date,
  items jsonb not null default '[]',   -- [{description, qty, rate}]
  tax_rate numeric(5,2) not null default 0,
  subtotal numeric(12,2) not null default 0,
  tax numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  currency text not null default 'PKR',
  status text not null default 'draft', -- draft, sent, paid, void
  paid_at date,
  notes text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create sequence invoice_no_seq;

create table settings (key text primary key, value jsonb not null);

-- helpers -------------------------------------------------------------------
create or replace function me_role() returns user_role language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active
$$;
create or replace function is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(me_role() = 'admin', false)
$$;
create or replace function is_staff() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(me_role() in ('admin','rep'), false)
$$;

-- next rep in turn (least recently assigned active rep)
create or replace function next_rep(exclude uuid default null) returns uuid language plpgsql security definer set search_path = public as $$
declare r uuid;
begin
  select id into r from profiles
   where role = 'rep' and active and (exclude is null or id <> exclude)
   order by last_assigned_at nulls first, created_at
   limit 1 for update skip locked;
  if r is not null then update profiles set last_assigned_at = now() where id = r; end if;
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
  else
    if new.owner_id is distinct from old.owner_id then
      if auth.uid() is not null and not is_admin() then
        raise exception 'Only the admin can move a lead to another rep';
      end if;
      new.assigned_at := now();
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;
create trigger leads_before before insert or update on leads for each row execute function leads_before();

create or replace function leads_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into activities(lead_id, user_id, kind, note) values (new.id, new.created_by, 'create', 'Lead added from ' || new.source);
  elsif new.owner_id is distinct from old.owner_id then
    insert into activities(lead_id, user_id, kind, note)
    values (new.id, auth.uid(), 'assign', 'Moved to ' || coalesce((select name from profiles where id = new.owner_id), 'nobody'));
  end if;
  return null;
end $$;
create trigger leads_after after insert or update of owner_id on leads for each row execute function leads_after();

-- the forced call result: one call, one result, one next date
create or replace function log_call(p_lead bigint, p_result text, p_note text, p_next timestamptz, p_stage lead_stage, p_lost_reason text default null)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if p_stage not in ('won','lost','not_qualified') and p_next is null then
    raise exception 'Pick the next call date';
  end if;
  insert into activities(lead_id, user_id, kind, result, note, next_action_at)
  values (p_lead, auth.uid(), 'call', p_result, nullif(p_note,''), p_next);
  update leads set calls_count = calls_count + 1, last_contact_at = now(), last_result = p_result,
         stage = p_stage, next_action_at = case when p_stage in ('won','lost','not_qualified') then null else p_next end,
         lost_reason = case when p_stage in ('lost','not_qualified') then coalesce(nullif(p_lost_reason,''), lost_reason) else lost_reason end
   where id = p_lead;
  if not found then raise exception 'Lead not found'; end if;
end $$;

-- leads not called within 30 minutes go to the next rep (only when another rep exists)
create or replace function pass_on_late_leads() returns int language plpgsql security definer set search_path = public as $$
declare l record; r uuid; n int := 0;
begin
  for l in select id, owner_id from leads
            where stage = 'new' and calls_count = 0 and assigned_at < now() - interval '30 minutes' and pass_count < 3
            for update skip locked loop
    r := next_rep(l.owner_id);
    if r is not null then
      update leads set owner_id = r, pass_count = pass_count + 1 where id = l.id;
      insert into activities(lead_id, kind, note) values (l.id, 'assign', 'Passed on: not called within 30 minutes');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
select cron.schedule('pass-on-late-leads', '*/5 * * * *', $$select public.pass_on_late_leads()$$);

-- numbering
create or replace function number_docs() returns trigger language plpgsql as $$
begin
  if tg_table_name = 'clients' and new.code is null then new.code := 'NMX-PK-' || lpad(nextval('client_code_seq')::text, 3, '0'); end if;
  if tg_table_name = 'contracts' and new.number is null then new.number := 'CT-' || to_char(now(),'YYYY') || '-' || lpad(nextval('contract_no_seq')::text, 4, '0'); end if;
  if tg_table_name = 'invoices' and new.number is null then new.number := 'INV-' || to_char(now(),'YYYY') || '-' || lpad(nextval('invoice_no_seq')::text, 4, '0'); end if;
  return new;
end $$;
create trigger clients_no before insert on clients for each row execute function number_docs();
create trigger contracts_no before insert on contracts for each row execute function number_docs();
create trigger invoices_no before insert on invoices for each row execute function number_docs();

-- users: admin creates logins directly (no email needed)
create or replace function admin_create_user(p_email text, p_password text, p_name text, p_role user_role, p_phone text default null)
returns uuid language plpgsql security definer set search_path = public, auth, extensions as $$
declare uid uuid := gen_random_uuid();
begin
  if auth.uid() is not null and not is_admin() then raise exception 'Admins only'; end if;
  if length(p_password) < 8 then raise exception 'Password must be at least 8 characters'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', lower(p_email),
    crypt(p_password, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', jsonb_build_object('name', p_name),
    now(), now(), '', '', '', '');
  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid::text, uid, jsonb_build_object('sub', uid::text, 'email', lower(p_email), 'email_verified', true), 'email', now(), now(), now());
  insert into profiles(id, name, email, phone, role) values (uid, p_name, lower(p_email), p_phone, p_role)
  on conflict (id) do update set name = excluded.name, role = excluded.role, phone = excluded.phone;
  return uid;
end $$;

create or replace function admin_set_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  if length(p_password) < 8 then raise exception 'Password must be at least 8 characters'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now() where id = p_user;
end $$;

-- anyone who signs up on their own gets no access until the admin approves
create or replace function on_auth_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, name, email, role) values (new.id, coalesce(new.raw_user_meta_data->>'name',''), new.email, 'pending')
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user after insert on auth.users for each row execute function on_auth_user();

-- full backup as one JSON (admin only)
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
    'templates', (select coalesce(jsonb_agg(t), '[]') from templates t),
    'settings', (select coalesce(jsonb_agg(s), '[]') from settings s));
end $$;

-- RLS ------------------------------------------------------------------------
alter table profiles enable row level security;
alter table leads enable row level security;
alter table activities enable row level security;
alter table clients enable row level security;
alter table templates enable row level security;
alter table contracts enable row level security;
alter table invoices enable row level security;
alter table settings enable row level security;

create policy p_sel on profiles for select using (id = auth.uid() or is_staff());
create policy p_upd on profiles for update using (is_admin()) with check (is_admin());

create policy l_sel on leads for select using (is_admin() or (is_staff() and owner_id = auth.uid()));
create policy l_ins on leads for insert with check (is_staff());
create policy l_upd on leads for update using (is_admin() or (is_staff() and owner_id = auth.uid()));
create policy l_del on leads for delete using (is_admin());

create policy a_sel on activities for select using (is_admin() or exists (select 1 from leads l where l.id = lead_id and l.owner_id = auth.uid() and is_staff()));
create policy a_ins on activities for insert with check (is_staff() and user_id = auth.uid() and (is_admin() or exists (select 1 from leads l where l.id = lead_id and l.owner_id = auth.uid())));

create policy c_sel on clients for select using (is_admin() or (is_staff() and owner_id = auth.uid()));
create policy c_ins on clients for insert with check (is_admin() or (is_staff() and owner_id = auth.uid()));
create policy c_upd on clients for update using (is_admin() or (is_staff() and owner_id = auth.uid()));
create policy c_del on clients for delete using (is_admin());

create policy t_sel on templates for select using (is_staff());
create policy t_all on templates for all using (is_admin()) with check (is_admin());

create policy ct_sel on contracts for select using (is_admin() or exists (select 1 from clients c where c.id = client_id and c.owner_id = auth.uid() and is_staff()));
create policy ct_ins on contracts for insert with check (is_admin() or exists (select 1 from clients c where c.id = client_id and c.owner_id = auth.uid() and is_staff()));
create policy ct_upd on contracts for update using (is_admin() or exists (select 1 from clients c where c.id = client_id and c.owner_id = auth.uid() and is_staff()));
create policy ct_del on contracts for delete using (is_admin());

create policy i_sel on invoices for select using (is_admin() or exists (select 1 from clients c where c.id = client_id and c.owner_id = auth.uid() and is_staff()));
create policy i_ins on invoices for insert with check (is_admin() or exists (select 1 from clients c where c.id = client_id and c.owner_id = auth.uid() and is_staff()));
create policy i_upd on invoices for update using (is_admin() or exists (select 1 from clients c where c.id = client_id and c.owner_id = auth.uid() and is_staff()));
create policy i_del on invoices for delete using (is_admin());

create policy s_sel on settings for select using (is_staff());
create policy s_all on settings for all using (is_admin()) with check (is_admin());

-- functions callable from the app
revoke execute on function next_rep(uuid), pass_on_late_leads() from public, anon, authenticated;
revoke execute on function admin_create_user(text,text,text,user_role,text), admin_set_password(uuid,text), backup_export() from public, anon;
grant execute on function admin_create_user(text,text,text,user_role,text), admin_set_password(uuid,text), backup_export(), log_call(bigint,text,text,timestamptz,lead_stage,text) to authenticated;
