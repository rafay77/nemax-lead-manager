-- 25 Dec 2026, Rafay: once the admin has typed the phone code, that browser is remembered.
-- Logging out, or using a rep login in the same browser, no longer means a new code. The password is always needed.
-- Remembered until 7 days after the code, the same limit as a normal sign-in. A lost phone or a new password ends it.
create table private.browsers (
  key_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  pass_mark text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create table private.trusted_sessions (
  session_id uuid primary key references auth.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
create index browsers_user_idx on private.browsers(user_id);
create index trusted_sessions_user_idx on private.trusted_sessions(user_id);
alter table private.browsers enable row level security;
alter table private.trusted_sessions enable row level security;

-- Right after the phone code: store the hash of the random key kept in this browser's cookie.
create or replace function remember_browser(p_key text) returns boolean language plpgsql security definer set search_path = public as $$
declare coded timestamptz;
begin
  select to_timestamp(max((a->>'timestamp')::bigint)) into coded
    from jsonb_array_elements(auth.jwt()->'amr') a where a->>'method' = 'totp';
  if auth.uid() is null or me_role() is null or auth.jwt()->>'aal' is distinct from 'aal2'
     or coded is null or coded < now() - interval '10 minutes' or length(coalesce(p_key, '')) < 64 then return false; end if;
  delete from private.browsers where expires_at < now();
  insert into private.browsers(key_hash, user_id, pass_mark, expires_at)
  select encode(sha256(convert_to(p_key, 'UTF8')), 'hex'), u.id, md5(u.encrypted_password), coded + interval '7 days' from auth.users u where u.id = auth.uid();
  return true;
end $$;

-- Right after the password: a remembered browser opens this session without a new code.
create or replace function open_remembered(p_key text) returns boolean language plpgsql security definer set search_path = public as $$
declare b private.browsers; sid uuid := (auth.jwt()->>'session_id')::uuid;
begin
  if auth.uid() is null or not exists (select 1 from jsonb_array_elements(auth.jwt()->'amr') a
      where a->>'method' = 'password' and (a->>'timestamp')::bigint > extract(epoch from now()) - 600) then return false; end if;
  select x.* into b from private.browsers x join auth.users u on u.id = x.user_id
   where x.key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex')
     and x.user_id = auth.uid() and x.expires_at > now() and x.pass_mark = md5(u.encrypted_password)
     and exists (select 1 from auth.mfa_factors f where f.user_id = x.user_id and f.status = 'verified' and f.created_at < x.created_at);
  if b.key_hash is null or not exists (select 1 from auth.sessions s where s.id = sid and s.user_id = auth.uid()) then return false; end if;
  insert into private.trusted_sessions values (sid, auth.uid(), b.expires_at)
    on conflict (session_id) do update set expires_at = excluded.expires_at;
  return true;
end $$;
revoke execute on function remember_browser(text), open_remembered(text) from public, anon;
grant execute on function remember_browser(text), open_remembered(text) to authenticated;

create or replace function me_role() returns user_role language sql stable security definer set search_path = public as $$
  select role from profiles
   where id = auth.uid() and active
     and (exists (select 1 from jsonb_array_elements(auth.jwt()->'amr') a
                  where (a->>'timestamp')::bigint > extract(epoch from now()) - 7*86400
                    and ((a->>'method' = 'totp' and auth.jwt()->>'aal' = 'aal2') or (a->>'method' = 'password' and role = 'rep')))
          or exists (select 1 from private.trusted_sessions t
                  where t.session_id = (auth.jwt()->>'session_id')::uuid and t.user_id = auth.uid() and t.expires_at > now()))
     and exists (select 1 from auth.sessions s
                  where s.id = (auth.jwt()->>'session_id')::uuid and (s.not_after is null or s.not_after > now()))
$$;
