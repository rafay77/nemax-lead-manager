-- The database itself asks for the phone code: a password alone, even used directly on the API, opens no data.
-- Every access rule goes through me_role(). The code must be under 7 days old and the session still open.
create or replace function me_role() returns user_role language sql stable security definer set search_path = public as $$
  select role from profiles
   where id = auth.uid() and active
     and auth.jwt()->>'aal' = 'aal2'
     and exists (select 1 from jsonb_array_elements(auth.jwt()->'amr') a
                  where a->>'method' = 'totp' and (a->>'timestamp')::bigint > extract(epoch from now()) - 7*86400)
     and exists (select 1 from auth.sessions s
                  where s.id = (auth.jwt()->>'session_id')::uuid and (s.not_after is null or s.not_after > now()))
$$;
