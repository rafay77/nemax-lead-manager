-- 25 Dec 2026: leads the website chose not to call (field ai_skipped, for example "AI agency").
create or replace function intake(p_key text, p_kind text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  src text; l leads; w private.incoming; v_norm text; v_ext text := nullif(trim(p->>'lead_id'), ''); biz text; r bigint; skipped text := left(nullif(trim(p->>'ai_skipped'), ''), 60);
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
    if skipped is not null and not exists (select 1 from private.incoming where phone_norm = v_norm and done_at is null) then
      -- the website chose not to call this person: file them as not qualified. A lead we already have keeps its stage.
      if l.id is null then
        r := private.new_lead(p, now());
        update leads set stage = 'not_qualified', lost_reason = skipped || ', not called', next_action_at = null, ai_verdict = 'skipped' where id = r;
      else
        r := l.id;
        update leads set form_count = form_count + 1, last_form_at = now() where id = r and ext_id is distinct from v_ext;
        if not found then return jsonb_build_object('ok', true, 'lead', r, 'duplicate', true); end if;
        update leads set ext_id = coalesce(v_ext, ext_id) where id = r;
      end if;
      insert into activities(lead_id, kind, note) values (r, 'form', concat_ws('. ', skipped || ', so the AI did not call', nullif(p->>'form_answer', ''), biz));
      return jsonb_build_object('ok', true, 'lead', r, 'new', l.id is null, 'skipped', true);
    end if;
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
