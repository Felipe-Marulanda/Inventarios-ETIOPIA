update public.admin_server_verifications
set session_id = 'legacy-invalid-' || user_id::text
where session_id is null;

alter table public.admin_server_verifications
  drop constraint admin_server_verifications_pkey;

alter table public.admin_server_verifications
  add column session_id text;

alter table public.admin_server_verifications
  alter column session_id set not null;

alter table public.admin_server_verifications
  add primary key (user_id, session_id);

create index if not exists admin_server_verifications_expiry_idx
  on public.admin_server_verifications (expires_at);

create or replace function app.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    app.current_role() = 'admin'
    and coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
    and not app.admin_is_locked((select auth.uid()))
    and exists (
      select 1
      from public.admin_server_verifications v
      where v.user_id = (select auth.uid())
        and v.session_id = coalesce((select auth.jwt() ->> 'session_id'), '')
        and v.expires_at > clock_timestamp()
    ),
    false
  );
$$;

create or replace function public.record_admin_server_verification(p_nonce text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_session_id text := auth.jwt() ->> 'session_id';
  v_nonce_hash text;
begin
  if v_user_id is null
    or v_session_id is null
    or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
    or not coalesce(app.current_role() = 'admin', false)
    or app.admin_is_locked(v_user_id)
    or p_nonce is null
    or length(p_nonce) < 32
  then
    return false;
  end if;

  v_nonce_hash := encode(sha256(convert_to(p_nonce, 'UTF8')), 'hex');

  if not exists (
    select 1
    from public.admin_verification_nonces n
    where n.user_id = v_user_id
      and n.nonce_hash = v_nonce_hash
      and n.used_at is null
      and n.expires_at > clock_timestamp()
  ) then
    return false;
  end if;

  update public.admin_verification_nonces
  set used_at = clock_timestamp()
  where user_id = v_user_id
    and nonce_hash = v_nonce_hash;

  insert into public.admin_server_verifications(
    user_id,
    session_id,
    verified_at,
    expires_at
  )
  values (
    v_user_id,
    v_session_id,
    clock_timestamp(),
    clock_timestamp() + interval '12 hours'
  )
  on conflict (user_id, session_id) do update
  set verified_at = excluded.verified_at,
      expires_at = excluded.expires_at;

  return true;
end;
$$;

revoke execute on function public.record_admin_server_verification(text) from public, anon;
grant execute on function public.record_admin_server_verification(text) to authenticated;

create or replace function app.increment_admin_mfa_failure(p_user_id uuid)
returns table(failed_attempts integer, locked boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempts integer;
begin
  insert into public.admin_verification_state(
    user_id,
    failed_attempts,
    locked_at,
    updated_at
  )
  values (
    p_user_id,
    1,
    null,
    clock_timestamp()
  )
  on conflict (user_id) do update
  set failed_attempts = least(public.admin_verification_state.failed_attempts + 1, 3),
      locked_at = case
        when public.admin_verification_state.failed_attempts + 1 >= 3
        then clock_timestamp()
        else null
      end,
      unlock_code_attempts = 0,
      updated_at = clock_timestamp()
  returning public.admin_verification_state.failed_attempts
  into v_attempts;

  return query
  select
    v_attempts,
    exists (
      select 1
      from public.admin_verification_state s
      where s.user_id = p_user_id
        and s.locked_at is not null
    );
end;
$$;

revoke execute on function app.increment_admin_mfa_failure(uuid) from public, anon, authenticated;
grant execute on function app.increment_admin_mfa_failure(uuid) to service_role;
