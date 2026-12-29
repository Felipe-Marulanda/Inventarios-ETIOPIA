create or replace function public.increment_admin_mfa_failure(p_user_id uuid)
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

revoke execute on function public.increment_admin_mfa_failure(uuid) from public, anon, authenticated;
grant execute on function public.increment_admin_mfa_failure(uuid) to service_role;