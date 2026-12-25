-- 25 Dec 2026, Rafay: admin and salesmen see the same leads at the same moment. Whoever presses Acquire is the lead handler,
-- so the admin sees which leads sit idle and who is on the rest. No more sharing out in turn, no more passing on after 30 minutes.
select cron.unschedule('pass-on-late-leads');

alter table leads add column handler_called boolean not null default false; -- the current handler has called at least once
create index leads_idle_idx on leads(stage) where owner_id is null;

-- Everyone reads every lead and its history. Payment lines stay with the handler and the admin. Only the handler and the admin change a lead.
alter policy l_sel on leads using ((select is_staff()));
alter policy a_sel on activities using ((select is_admin()) or ((select is_staff()) and (kind <> 'payment' or exists (select 1 from leads l where l.id = lead_id and l.owner_id = auth.uid()))));
alter policy a_ins on activities with check (is_staff() and user_id = auth.uid()
  and (is_admin() or kind = 'note' or exists (select 1 from leads l where l.id = lead_id and l.owner_id = auth.uid())));

create or replace function leads_before() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, auth.uid());
    -- a salesman's own lead is theirs; every other lead waits for someone to acquire it
    if new.owner_id is null and me_role() = 'rep' then new.owner_id := auth.uid(); end if;
    if new.owner_id is not null then new.assigned_at := now(); end if;
    if new.next_action_at is null and new.stage = 'new' then new.next_action_at := now(); end if;
    if new.stage = 'won' and auth.uid() is not null then raise exception 'Upload the payment proof first'; end if;
  else
    if new.owner_id is distinct from old.owner_id then
      -- a salesman can only take a free lead or let go of their own
      if auth.uid() is not null and not is_admin()
         and not (old.owner_id is null and new.owner_id = auth.uid()) and not (old.owner_id = auth.uid() and new.owner_id is null) then
        raise exception 'Only the admin can move a lead to someone else';
      end if;
      new.assigned_at := case when new.owner_id is null then null else now() end;
      new.handler_called := false;
    end if;
    if new.stage = 'won' and old.stage <> 'won' and auth.uid() is not null and not has_payment(new.id, null) then
      raise exception 'Upload the payment proof first';
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;

create or replace function leads_after() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into activities(lead_id, user_id, kind, note) values (new.id, new.created_by, 'create', 'Lead added from ' || new.source);
  elsif new.owner_id is distinct from old.owner_id and (auth.uid() is not null or new.owner_id is not null) then
    insert into activities(lead_id, user_id, kind, note)
    values (new.id, auth.uid(), 'assign', case when new.owner_id is null then 'Released, free for anyone' when new.owner_id = auth.uid() then 'Acquired the lead'
      else 'Given to ' || coalesce((select name from profiles where id = new.owner_id), 'nobody') end);
  end if;
  return null;
end $$;

-- One winner, even when two people press at the same second.
create or replace function acquire_lead(p_lead bigint) returns void language plpgsql security definer set search_path = public as $$
declare l leads;
begin
  if not is_staff() then raise exception 'Sign in first'; end if;
  select * into l from leads where id = p_lead for update;
  if l.id is null then raise exception 'Lead not found'; end if;
  if l.owner_id = auth.uid() then return; end if;
  if l.owner_id is not null then raise exception '% already took this lead', coalesce((select nullif(name, '') from profiles where id = l.owner_id), 'Someone'); end if;
  update leads set owner_id = auth.uid() where id = p_lead;
end $$;

create or replace function release_lead(p_lead bigint) returns void language plpgsql security definer set search_path = public as $$
declare l leads;
begin
  select * into l from leads where id = p_lead for update;
  if l.id is null or not (is_admin() or (is_staff() and l.owner_id = auth.uid())) then raise exception 'This is not your lead'; end if;
  if exists (select 1 from clients where lead_id = p_lead) then raise exception 'This lead already has a client record. The admin can give it to someone else'; end if;
  update leads set owner_id = null where id = p_lead;
end $$;

create or replace function log_call(p_lead bigint, p_result text, p_note text, p_next timestamptz, p_stage lead_stage, p_lost_reason text default null)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if p_stage not in ('won','lost','not_qualified') and p_next is null then
    raise exception 'Pick the next call date';
  end if;
  if not exists (select 1 from leads where id = p_lead and owner_id is not null) then raise exception 'Press Acquire first'; end if;
  if not is_admin() and not exists (select 1 from leads where id = p_lead and owner_id = auth.uid()) then raise exception 'Someone else is on this lead'; end if;
  insert into activities(lead_id, user_id, kind, result, note, next_action_at)
  values (p_lead, auth.uid(), 'call', p_result, nullif(p_note,''), p_next);
  update leads set calls_count = calls_count + 1, last_contact_at = now(), last_result = p_result, handler_called = true,
         stage = p_stage, next_action_at = case when p_stage in ('won','lost','not_qualified') then null else p_next end,
         lost_reason = case when p_stage in ('lost','not_qualified') then coalesce(nullif(p_lost_reason,''), lost_reason) else lost_reason end
   where id = p_lead;
  if not found then raise exception 'Lead not found'; end if;
end $$;

-- The numbers on the tabs of the lead list and on the admin's to-do strip: the same for everyone, except mine.
create or replace function lead_counts() returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('all', count(*), 'open', count(*) filter (where o), 'idle', count(*) filter (where o and owner_id is null),
    'mine', count(*) filter (where o and owner_id = auth.uid()), 'waiting', count(*) filter (where o and owner_id is not null and not handler_called),
    'working', count(*) filter (where o and owner_id is not null and handler_called),
    'late', count(*) filter (where o and next_action_at < now() - interval '30 minutes'))
  from (select *, stage not in ('won','lost','not_qualified') as o from leads) l
$$;

create or replace function on_ai_call_now() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'Sign in first'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('name', data->>'name', 'business', data->>'business', 'at', received_at, 'tries', jsonb_array_length(calls)) order by received_at desc), '[]')
    from private.incoming where done_at is null);
end $$;

revoke execute on function acquire_lead(bigint), release_lead(bigint), lead_counts() from public, anon;
grant execute on function acquire_lead(bigint), release_lead(bigint), lead_counts() to authenticated;

-- Every current lead is free to acquire. The one in Proposal was sold by Rafay himself and stays his.
update leads set owner_id = null where owner_id is not null and stage <> 'proposal' and not handler_called;
update leads set handler_called = true where stage = 'proposal' and owner_id is not null;
