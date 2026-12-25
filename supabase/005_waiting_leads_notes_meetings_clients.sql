-- Round 3, 25 Dec 2026: leads appear after the AI call, notes on cards, meetings, active clients.

-- 1. Website leads wait here while the AI is calling them -------------------------------------------------
create table private.incoming (
  id bigint generated always as identity primary key,
  ext_id text,
  phone_norm text not null,
  data jsonb not null,                       -- the form
  calls jsonb not null default '[]',         -- every AI call result, oldest first
  received_at timestamptz not null default now(),
  last_call_at timestamptz,
  lead_id bigint references leads(id) on delete set null,
  done_at timestamptz                        -- when it became a lead
);
create unique index incoming_open_uniq on private.incoming(phone_norm) where done_at is null;
create index incoming_ext_idx on private.incoming(ext_id);

alter table leads
  add column ai_details text,                -- everything else the AI call collected, one "Label: value" per line
  add column ai_transcript text,
  add column note_count int not null default 0,
  add column last_note text;

create or replace function private.new_lead(p jsonb, p_form_at timestamptz) returns bigint
language plpgsql security definer set search_path = public as $$
declare biz text := nullif(trim(p->>'business'), ''); r bigint;
begin
  insert into leads(name, phone, business_name, website, industry, email, city, source, campaign, ad_set, ad, form_answer, ext_id, form_count, last_form_at, next_action_at)
  values (coalesce(nullif(trim(p->>'name'), ''), 'No name'), trim(p->>'phone'), biz, case when biz ~* '^\S+\.[a-z]{2,}(/\S*)?$' then biz end, nullif(p->>'industry', ''),
    nullif(p->>'email', ''), nullif(p->>'city', ''), coalesce(nullif(p->>'source', ''), 'Website form'), nullif(p->>'campaign', ''), nullif(p->>'ad_set', ''), nullif(p->>'ad', ''),
    nullif(p->>'form_answer', ''), nullif(trim(p->>'lead_id'), ''), 1, p_form_at, now())
  returning id into r;
  return r;
end $$;

create or replace function private.ai_answered(p jsonb) returns boolean language sql immutable as $$
  select lower(coalesce(p->>'call_status', '')) not in ('no-answer', 'busy', 'failed') and lower(coalesce(p->>'disposition', '')) <> 'voicemail'
$$;

create or replace function private.apply_ai_call(p_lead bigint, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare verdict text := lower(coalesce(p->>'disposition', '')); answered boolean := private.ai_answered(p); details text; lines text;
begin
  details := nullif(concat_ws(E'\n', nullif(p->>'details', ''), 'Questions: ' || nullif(p->>'questions', ''), 'Price reaction: ' || nullif(p->>'price_reaction', '')), '');
  lines := nullif(concat_ws(E'\n', nullif(p->>'summary', ''), 'Callback: ' || nullif(p->>'callback', ''), details, 'Recording: ' || nullif(p->>'recording', '')), '');
  insert into activities(lead_id, kind, result, note)
  values (p_lead, 'ai_call', case when answered then coalesce(nullif(verdict, ''), 'answered') else 'no_answer' end, lines);
  update leads set ai_called_at = now(),
    ai_verdict = case when answered then coalesce(nullif(verdict, ''), ai_verdict, 'answered') else coalesce(ai_verdict, 'no_answer') end,
    ai_summary = coalesce(nullif(p->>'summary', ''), ai_summary), ai_callback = coalesce(nullif(p->>'callback', ''), ai_callback),
    ai_details = coalesce(details, ai_details), ai_transcript = coalesce(nullif(p->>'transcript', ''), ai_transcript),
    ai_recording = coalesce(nullif(p->>'recording', ''), ai_recording),
    stage = case when verdict = 'opt_out' and stage <> 'won' then 'lost' else stage end,
    lost_reason = case when verdict = 'opt_out' and stage <> 'won' then 'Asked not to be called' else lost_reason end,
    next_action_at = case when verdict = 'opt_out' then null when stage = 'new' and next_action_at > now() then now() else next_action_at end
   where id = p_lead;
end $$;

-- the wait is over: make the lead, with every AI call on it
create or replace function private.release_incoming(p_id bigint) returns bigint
language plpgsql security definer set search_path = public as $$
declare w private.incoming; r bigint; c jsonb;
begin
  select * into w from private.incoming where id = p_id and done_at is null for update;
  if w.id is null then return null; end if;
  select id into r from leads where phone_norm = w.phone_norm;   -- somebody may have added them by hand meanwhile
  if r is null then r := private.new_lead(w.data, w.received_at); end if;
  for c in select * from jsonb_array_elements(w.calls) loop perform private.apply_ai_call(r, c); end loop;
  if jsonb_array_length(w.calls) = 0 then
    insert into activities(lead_id, kind, note) values (r, 'form', 'No AI call result arrived. Call them yourself.');
  end if;
  update private.incoming set done_at = now(), lead_id = r where id = w.id;
  return r;
end $$;

-- safety net, every minute: a lead is never stuck because a call result got lost
create or replace function private.release_late() returns int language plpgsql security definer set search_path = public as $$
declare i bigint; n int := 0;
begin
  for i in select id from private.incoming where done_at is null and
      ((last_call_at is null and received_at < now() - interval '15 minutes')      -- no result at all
       or last_call_at < now() - interval '50 minutes') loop                       -- a promised redial never reported back
    perform private.release_incoming(i); n := n + 1;
  end loop;
  return n;
end $$;
select cron.schedule('release-late-leads', '* * * * *', $$select private.release_late()$$);

create or replace function intake(p_key text, p_kind text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  src text; l leads; w private.incoming; v_norm text; v_ext text := nullif(trim(p->>'lead_id'), ''); biz text; r bigint;
begin
  update private.intake_keys set last_used_at = now()
   where active and key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'utf8')), 'hex') returning name into src;
  if src is null then return jsonb_build_object('ok', false, 'why', 'bad key'); end if;
  v_norm := nullif(right(regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g'), 10), '');

  if p_kind = 'lead' then
    if v_norm is null then return jsonb_build_object('ok', false, 'why', 'no phone'); end if;
    biz := nullif(trim(p->>'business'), '');
    perform pg_advisory_xact_lock(hashtext('lead:' || v_norm));
    select * into l from leads where phone_norm = v_norm;
    if l.id is null then
      select * into w from private.incoming where phone_norm = v_norm and done_at is null;
      if w.id is not null then
        update private.incoming set data = w.data || jsonb_strip_nulls(p), ext_id = coalesce(v_ext, ext_id) where id = w.id;
        return jsonb_build_object('ok', true, 'waiting', true, 'duplicate', true);
      end if;
      if (p->>'ai_calling') = 'true' then
        insert into private.incoming(ext_id, phone_norm, data) values (v_ext, v_norm, p);
        return jsonb_build_object('ok', true, 'waiting', true);
      end if;
      return jsonb_build_object('ok', true, 'lead', private.new_lead(p, now()), 'new', true);
    end if;
    if v_ext is not null and l.ext_id = v_ext then
      return jsonb_build_object('ok', true, 'lead', l.id, 'duplicate', true);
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
    select * into w from private.incoming where done_at is null and ((v_ext is not null and ext_id = v_ext) or (v_norm is not null and phone_norm = v_norm)) limit 1 for update;
    if w.id is not null then
      update private.incoming set calls = calls || jsonb_build_array(p), last_call_at = now() where id = w.id;
      -- not reached and another try is coming: keep waiting for it
      if not private.ai_answered(p) and (p->>'more_calls') = 'true' then return jsonb_build_object('ok', true, 'waiting', true); end if;
      return jsonb_build_object('ok', true, 'lead', private.release_incoming(w.id), 'new', true);
    end if;
    if v_ext is not null then select id into r from leads where ext_id = v_ext; end if;
    if r is null and v_ext is not null then select lead_id into r from private.incoming where ext_id = v_ext and lead_id is not null order by id desc limit 1; end if;
    if r is null and v_norm is not null then select id into r from leads where phone_norm = v_norm; end if;
    if r is null then return jsonb_build_object('ok', false, 'why', 'lead not found'); end if;
    perform private.apply_ai_call(r, p);
    return jsonb_build_object('ok', true, 'lead', r);
  end if;
  return jsonb_build_object('ok', false, 'why', 'unknown kind');
end $$;

create or replace function on_ai_call_now() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('name', data->>'name', 'business', data->>'business', 'at', received_at, 'tries', jsonb_array_length(calls)) order by received_at desc), '[]')
    from private.incoming where done_at is null);
end $$;

-- 2. Notes ---------------------------------------------------------------------------------------------------
create or replace function notes_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update leads set note_count = note_count + 1, last_note = left(new.note, 200) where id = new.lead_id;
  return null;
end $$;
create trigger notes_after after insert on activities for each row when (new.kind = 'note') execute function notes_after();
update leads l set note_count = n.c, last_note = left(n.t, 200)
  from (select lead_id, count(*) c, (array_agg(note order by created_at desc))[1] t from activities where kind = 'note' group by 1) n where n.lead_id = l.id;

-- names only, so a rep sees who wrote a note
create or replace function staff_names() returns table(id uuid, name text, role user_role) language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.role from profiles p where is_staff() and p.role <> 'pending'
$$;

-- 3. Meetings --------------------------------------------------------------------------------------------------
create table meetings (
  id bigint generated always as identity primary key,
  lead_id bigint not null references leads(id) on delete cascade,
  owner_id uuid not null references profiles(id),
  starts_at timestamptz not null,
  minutes int not null default 30 check (minutes between 5 and 480),
  kind text not null default 'online' check (kind in ('online','phone','visit')),
  place text,                                -- meeting link or address
  note text,
  status text not null default 'scheduled' check (status in ('scheduled','done','no_show','cancelled')),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index meetings_time_idx on meetings(starts_at);
create index meetings_owner_idx on meetings(owner_id, starts_at);
create index meetings_lead_idx on meetings(lead_id);
alter table meetings enable row level security;
-- Read only from the app. Writes go through book_meeting and set_meeting.
create policy m_sel on meetings for select using (is_admin() or (is_staff() and owner_id = auth.uid()));

create or replace function book_meeting(p_lead bigint, p_at timestamptz, p_minutes int, p_kind text, p_place text, p_note text, p_id bigint default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare l leads; o uuid; r bigint; clash text; t text := to_char(p_at at time zone 'Asia/Karachi', 'FMDD Mon, FMHH12:MI AM');
begin
  select * into l from leads where id = p_lead for update;
  if l.id is null or not (is_admin() or (is_staff() and l.owner_id = auth.uid())) then raise exception 'Lead not found'; end if;
  if p_at is null or p_at < now() - interval '5 minutes' then raise exception 'Pick a time in the future'; end if;
  o := coalesce(l.owner_id, auth.uid());
  perform pg_advisory_xact_lock(hashtext('meet:' || o));
  select coalesce(x.business_name, x.name) || ' at ' || to_char(m.starts_at at time zone 'Asia/Karachi', 'FMHH12:MI AM') into clash
    from meetings m join leads x on x.id = m.lead_id
   where m.owner_id = o and m.status = 'scheduled' and m.id is distinct from p_id
     and tstzrange(m.starts_at, m.starts_at + make_interval(mins => m.minutes)) && tstzrange(p_at, p_at + make_interval(mins => p_minutes)) limit 1;
  if clash is not null then raise exception 'There is already a meeting then: %', clash; end if;
  if p_id is null then
    insert into meetings(lead_id, owner_id, starts_at, minutes, kind, place, note, created_by)
    values (p_lead, o, p_at, p_minutes, p_kind, nullif(p_place,''), nullif(p_note,''), auth.uid()) returning id into r;
  else
    update meetings set starts_at = p_at, minutes = p_minutes, kind = p_kind, place = nullif(p_place,''), note = nullif(p_note,''), status = 'scheduled'
     where id = p_id and lead_id = p_lead returning id into r;
    if r is null then raise exception 'Meeting not found'; end if;
  end if;
  insert into activities(lead_id, user_id, kind, note) values (p_lead, auth.uid(), 'meeting', case when p_id is null then 'Meeting booked for ' else 'Meeting moved to ' end || t || coalesce('. ' || nullif(p_note,''), ''));
  if l.stage not in ('won','lost','not_qualified') then
    update leads set next_action_at = p_at, stage = case when stage in ('new','contacted','follow_up','qualified') then 'demo' else stage end where id = p_lead;
  end if;
  return r;
end $$;

create or replace function set_meeting(p_id bigint, p_status text) returns void language plpgsql security definer set search_path = public as $$
declare m meetings;
begin
  if p_status not in ('scheduled','done','no_show','cancelled') then raise exception 'Unknown status'; end if;
  select * into m from meetings where id = p_id for update;
  if m.id is null or not (is_admin() or (is_staff() and m.owner_id = auth.uid())) then raise exception 'Meeting not found'; end if;
  update meetings set status = p_status where id = p_id;
  insert into activities(lead_id, user_id, kind, note) values (m.lead_id, auth.uid(), 'meeting',
    case p_status when 'done' then 'Meeting done' when 'no_show' then 'They did not show up to the meeting' when 'cancelled' then 'Meeting cancelled' else 'Meeting open again' end);
  -- after a no-show or a cancelled meeting the rep has to call now
  if p_status in ('no_show','cancelled') then
    update leads set next_action_at = now() where id = m.lead_id and stage not in ('won','lost','not_qualified');
  end if;
end $$;

create or replace function meetings_follow_owner() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.owner_id is not null then update meetings set owner_id = new.owner_id where lead_id = new.id and status = 'scheduled'; end if;
  return null;
end $$;
create trigger meetings_follow_owner after update of owner_id on leads for each row when (new.owner_id is distinct from old.owner_id) execute function meetings_follow_owner();

-- 4. Active clients ----------------------------------------------------------------------------------------------
alter table clients
  add column next_due date,                  -- next monthly payment
  add column live_on date,
  add column service_number text,            -- the number their AI answers or calls from
  add column setup jsonb not null default '{}';  -- finished setup steps

create or replace function clients_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and new.status <> 'awaiting_payment'
     and (tg_op = 'INSERT' or old.status = 'awaiting_payment') and not has_payment(new.lead_id, new.id) then
    raise exception 'Upload the payment proof first';
  end if;
  if new.status = 'awaiting_payment' then new.became_client_at := null;
  elsif new.became_client_at is null then new.became_client_at := now(); end if;
  -- setup, live date and billing date belong to the admin
  if tg_op = 'UPDATE' and auth.uid() is not null and not is_admin() then
    new.next_due := old.next_due; new.live_on := old.live_on; new.service_number := old.service_number; new.setup := old.setup;
  end if;
  return new;
end $$;

-- a confirmed payment moves the next due date: the first one starts the month, every later monthly payment adds one
create or replace function payments_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'verified' and new.client_id is not null and (tg_op = 'INSERT' or old.status <> 'verified') then
    update clients set next_due = case
        when next_due is null then (new.paid_on + interval '1 month')::date
        when monthly_fee > 0 and new.amount >= monthly_fee * 0.9 then (next_due + interval '1 month')::date
        else next_due end
     where id = new.client_id;
  end if;
  return null;
end $$;
create trigger payments_after after insert or update of status on payments for each row execute function payments_after();

create or replace function admin_clients(p_view text default 'all', p_q text default '') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Karachi')::date; r jsonb;
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  with c as (
    select c.*, p.name rep, c.status in ('onboarding','active') as running,
      c.status in ('onboarding','active') and c.next_due < today as overdue,
      c.status in ('onboarding','active') and c.next_due between today and today + 7 as due_soon,
      (select max(paid_on) from payments x where x.client_id = c.id and x.status = 'verified') last_paid,
      (select coalesce(sum(amount),0) from payments x where x.client_id = c.id and x.status = 'verified') paid_total,
      exists (select 1 from payments x where x.client_id = c.id and x.status = 'pending') to_check,
      exists (select 1 from contracts k where k.client_id = c.id and k.status = 'signed') signed
    from clients c left join profiles p on p.id = c.owner_id where c.status <> 'awaiting_payment'),
  v as (select * from c where (coalesce(p_q,'') = '' or concat_ws(' ', business_name, contact_name, phone, code, service_number) ilike '%' || p_q || '%')
    and case p_view when 'setup' then status = 'onboarding' when 'live' then status = 'active' when 'overdue' then overdue when 'due' then due_soon
      when 'paused' then status = 'paused' when 'left' then status = 'churned' else running end)
  select jsonb_build_object(
    'running', (select count(*) from c where running), 'setup', (select count(*) from c where status = 'onboarding'), 'live', (select count(*) from c where status = 'active'),
    'paused', (select count(*) from c where status = 'paused'), 'left', (select count(*) from c where status = 'churned'),
    'overdue', (select count(*) from c where overdue), 'overdue_rs', (select coalesce(sum(monthly_fee),0) from c where overdue and currency = 'PKR'),
    'due', (select count(*) from c where due_soon), 'due_rs', (select coalesce(sum(monthly_fee),0) from c where due_soon and currency = 'PKR'),
    'mrr', (select coalesce(sum(monthly_fee),0) from c where running and currency = 'PKR'),
    'plans', (select coalesce(jsonb_agg(jsonb_build_object('plan', plan, 'n', n) order by n desc), '[]') from (select coalesce(plan,'No plan') plan, count(*) n from c where running group by 1) z),
    'found', (select count(*) from v),
    'rows', (select coalesce(jsonb_agg(to_jsonb(z)), '[]') from (select id, code, business_name, contact_name, phone, city, plan, monthly_fee, currency, status, rep, next_due, overdue, due_soon,
        last_paid, paid_total, to_check, signed, live_on, service_number, setup, became_client_at from v order by overdue desc, next_due nulls last, became_client_at desc limit 200) z))
  into r;
  return r;
end $$;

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
    'meetings', (select coalesce(jsonb_agg(m), '[]') from meetings m),
    'waiting_for_ai_call', (select coalesce(jsonb_agg(w), '[]') from private.incoming w where done_at is null),
    'templates', (select coalesce(jsonb_agg(t), '[]') from templates t),
    'settings', (select coalesce(jsonb_agg(s), '[]') from settings s));
end $$;

revoke execute on function on_ai_call_now(), staff_names(), admin_clients(text,text), book_meeting(bigint,timestamptz,int,text,text,text,bigint), set_meeting(bigint,text) from public, anon;
grant execute on function on_ai_call_now(), staff_names(), admin_clients(text,text), book_meeting(bigint,timestamptz,int,text,text,text,bigint), set_meeting(bigint,text) to authenticated;
revoke execute on function notes_after(), meetings_follow_owner(), payments_after() from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
