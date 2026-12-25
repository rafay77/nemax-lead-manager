-- Round 3 fix, 25 Dec 2026: a lead closed as junk or lost comes back to the call list when a new AI call says they want to talk.
create or replace function private.apply_ai_call(p_lead bigint, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare verdict text := lower(coalesce(p->>'disposition', '')); answered boolean := private.ai_answered(p); details text; lines text; wants boolean;
begin
  wants := answered and verdict in ('hot', 'booked', 'callback');
  details := nullif(concat_ws(E'\n', nullif(p->>'details', ''), 'Questions: ' || nullif(p->>'questions', ''), 'Price reaction: ' || nullif(p->>'price_reaction', '')), '');
  lines := nullif(concat_ws(E'\n', nullif(p->>'summary', ''), 'Callback: ' || nullif(p->>'callback', ''), details, 'Recording: ' || nullif(p->>'recording', '')), '');
  insert into activities(lead_id, kind, result, note)
  values (p_lead, 'ai_call', case when answered then coalesce(nullif(verdict, ''), 'answered') else 'no_answer' end, lines);
  update leads set ai_called_at = now(),
    ai_verdict = case when answered then coalesce(nullif(verdict, ''), ai_verdict, 'answered') else coalesce(ai_verdict, 'no_answer') end,
    ai_summary = coalesce(nullif(p->>'summary', ''), ai_summary), ai_callback = coalesce(nullif(p->>'callback', ''), ai_callback),
    ai_details = coalesce(details, ai_details), ai_transcript = coalesce(nullif(p->>'transcript', ''), ai_transcript),
    ai_recording = coalesce(nullif(p->>'recording', ''), ai_recording),
    stage = case when verdict = 'opt_out' and stage <> 'won' then 'lost' when wants and stage in ('not_qualified', 'lost') then 'follow_up' else stage end,
    lost_reason = case when verdict = 'opt_out' and stage <> 'won' then 'Asked not to be called' when wants and stage in ('not_qualified', 'lost') then null else lost_reason end,
    next_action_at = case when verdict = 'opt_out' then null when wants and stage in ('not_qualified', 'lost') then now()
      when stage = 'new' and next_action_at > now() then now() else next_action_at end
   where id = p_lead;
end $$;
revoke all on function private.apply_ai_call(bigint, jsonb) from public, anon, authenticated;
