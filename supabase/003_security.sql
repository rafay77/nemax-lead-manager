-- Security round, 25 Dec 2026.

-- Logins are made by an admin only. A sign-up sent straight to the auth API is refused.
create or replace function on_auth_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if session_user = 'supabase_auth_admin' then raise exception 'Sign-up is closed'; end if;
  insert into profiles(id, name, email, role) values (new.id, coalesce(new.raw_user_meta_data->>'name',''), new.email, 'pending')
  on conflict (id) do nothing;
  return new;
end $$;

-- Longer passwords; a new password signs the person out everywhere.
create or replace function admin_set_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = public, auth, extensions as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  if length(p_password) < 12 then raise exception 'Password must be at least 12 characters'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now() where id = p_user;
  if p_user <> auth.uid() then update auth.sessions set not_after = now() where user_id = p_user; end if;
end $$;

-- Lost phone: the linked app stops counting and the person is signed out.
create or replace function admin_reset_phone(p_user uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  if p_user = auth.uid() then raise exception 'Ask another admin to reset your own phone'; end if;
  update auth.mfa_factors set status = 'unverified', updated_at = now() where user_id = p_user;
  update auth.sessions set not_after = now() where user_id = p_user;
end $$;
revoke execute on function admin_reset_phone(uuid) from public, anon;
grant execute on function admin_reset_phone(uuid) to authenticated;

-- Same as before, with the longer password rule.
create or replace function admin_create_user(p_email text, p_password text, p_name text, p_role user_role, p_phone text default null)
returns uuid language plpgsql security definer set search_path = public, auth, extensions as $$
declare uid uuid := gen_random_uuid();
begin
  if auth.uid() is not null and not is_admin() then raise exception 'Admins only'; end if;
  if length(p_password) < 12 then raise exception 'Password must be at least 12 characters'; end if;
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
