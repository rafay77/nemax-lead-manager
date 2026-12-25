-- Trash is a closed stage: out of the call queue, alerts and counts. Nothing is deleted.
do $$
declare p record; src text; new_src text;
begin
  for p in select * from (values
    ('public.log_call', '\(''won'',\s*''lost'',\s*''not_qualified''\)', '(''won'',''lost'',''not_qualified'',''trash'')'),
    ('public.book_meeting', '\(''won'',\s*''lost'',\s*''not_qualified''\)', '(''won'',''lost'',''not_qualified'',''trash'')'),
    ('public.set_meeting', '\(''won'',\s*''lost'',\s*''not_qualified''\)', '(''won'',''lost'',''not_qualified'',''trash'')'),
    -- a trashed lead who fills the form again comes back only if the AI call says they want to talk, like junk
    ('private.apply_ai_call', '\(''not_qualified'',\s*''lost''\)', '(''not_qualified'', ''lost'', ''trash'')'),
    ('public.intake', '\(''won'',\s*''not_qualified''\)', '(''won'', ''not_qualified'', ''trash'')'),
    ('public.admin_dashboard', 'stage = ''not_qualified''\) junk', 'stage in (''not_qualified'',''trash'')) junk')
  ) v(fn, pat, rep) loop
    select pg_get_functiondef(p.fn::regproc) into src;
    new_src := regexp_replace(src, p.pat, p.rep, 'g');
    if new_src = src then raise exception '% was not changed', p.fn; end if;
    execute new_src;
  end loop;
end $$;

create or replace function lead_counts() returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('all', count(*) filter (where stage <> 'trash'), 'open', count(*) filter (where o), 'idle', count(*) filter (where o and owner_id is null),
    'mine', count(*) filter (where o and owner_id = auth.uid()), 'waiting', count(*) filter (where o and owner_id is not null and not handler_called),
    'working', count(*) filter (where o and owner_id is not null and handler_called),
    'late', count(*) filter (where o and next_action_at < now() - interval '30 minutes'), 'trash', count(*) filter (where stage = 'trash'))
  from (select *, stage not in ('won','lost','not_qualified','trash') as o from leads) l
$$;

-- Into Trash or out of it. Works on a free lead without acquiring it; a lead someone is on stays theirs and the admin's.
create or replace function move_trash(p_lead bigint, p_stage lead_stage) returns void language plpgsql security definer set search_path = public as $$
declare l leads;
begin
  if not is_staff() then raise exception 'Sign in first'; end if;
  select * into l from leads where id = p_lead for update;
  if l.id is null then raise exception 'Lead not found'; end if;
  if not is_admin() and l.owner_id is not null and l.owner_id <> auth.uid() then raise exception 'Someone else is on this lead'; end if;
  if l.stage = p_stage then return; end if;
  if p_stage <> 'trash' and l.stage <> 'trash' then raise exception 'Press Acquire first'; end if;
  if l.stage = 'won' then raise exception 'A paying client cannot go to Trash'; end if;
  update leads set stage = p_stage, next_action_at = case when p_stage in ('won','lost','not_qualified','trash') then null else coalesce(next_action_at, now()) end where id = p_lead;
  insert into activities(lead_id, user_id, kind, note) values (p_lead, auth.uid(), 'stage', l.stage || ' → ' || p_stage);
end $$;
revoke execute on function move_trash(bigint, lead_stage) from public, anon;
grant execute on function move_trash(bigint, lead_stage) to authenticated;
