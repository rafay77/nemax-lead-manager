-- 25 Dec 2026, Rafay: reps sign in with their password only. The admin still needs the phone code.
-- Both sign in again after 7 days, and a closed session opens nothing.
create or replace function me_role() returns user_role language sql stable security definer set search_path = public as $$
  select role from profiles
   where id = auth.uid() and active
     and exists (select 1 from jsonb_array_elements(auth.jwt()->'amr') a
                  where (a->>'timestamp')::bigint > extract(epoch from now()) - 7*86400
                    and ((a->>'method' = 'totp' and auth.jwt()->>'aal' = 'aal2') or (a->>'method' = 'password' and role = 'rep')))
     and exists (select 1 from auth.sessions s
                  where s.id = (auth.jwt()->>'session_id')::uuid and (s.not_after is null or s.not_after > now()))
$$;
