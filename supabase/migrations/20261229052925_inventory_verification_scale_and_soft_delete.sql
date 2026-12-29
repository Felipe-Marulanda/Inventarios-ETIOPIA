alter table public.products
  add column if not exists measurement_type text not null default 'units',
  add column if not exists scale_minimum integer;

alter table public.products
  add constraint products_measurement_type_check
  check (measurement_type in ('units', 'scale'));

alter table public.products
  add constraint products_scale_minimum_check
  check (scale_minimum is null or scale_minimum between 0 and 4);

update public.products
set measurement_type = 'scale'
where name in (
  'Guiso/ahogado', 'Ensalada', 'Pico de gallo', 'Salsa verde',
  'Chimichurri', 'Vinagreta', 'Ceviche', 'Birria', 'Dulce de leche',
  'Miel', 'Queso en bloque', 'Queso parmesano', 'Jamón', 'Panko',
  'Salsa BBQ', 'Salsa leña', 'Salsa roja', 'Salsa de maíz',
  'Salsa cheddar', 'Límpido', 'Desengrasante', 'Tocineta'
);

update public.products
set active = true
where area = 'cocina'
  and name = 'Pollo tender';

alter table public.inventory_entries
  add column if not exists level_value integer;

alter table public.inventory_entries
  add constraint inventory_entries_level_value_check
  check (level_value is null or level_value between 0 and 4);

alter table public.inventory_entries
  drop constraint if exists inventory_entries_quantity_source_check;

alter table public.inventory_entries
  add constraint inventory_entries_quantity_source_check
  check (
    (quantity_source = 'none' and quantity is null and level_value is null)
    or (quantity_source = 'legacy_unknown' and quantity = 0)
    or (
      quantity_source in ('entered', 'carried', 'legacy')
      and quantity is not null
      and level_value is null
    )
    or (
      quantity_source = 'level'
      and quantity is null
      and level_value is not null
    )
  );

create table if not exists public.admin_verification_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  failed_attempts integer not null default 0 check (failed_attempts between 0 and 3),
  locked_at timestamptz,
  unlock_code_hash text,
  unlock_code_attempts integer not null default 0 check (unlock_code_attempts between 0 and 3),
  unlock_code_expires_at timestamptz,
  resend_count integer not null default 0,
  resend_window_started_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_verification_nonces (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nonce_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_server_verifications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  verified_at timestamptz not null default now(),
  expires_at timestamptz not null
);

alter table public.admin_verification_state enable row level security;
alter table public.admin_verification_nonces enable row level security;
alter table public.admin_server_verifications enable row level security;

create policy "verification_state_read_own" on public.admin_verification_state
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "server_verifications_read_own" on public.admin_server_verifications
  for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function app.admin_is_locked(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_verification_state s
    where s.user_id = p_user_id
      and s.locked_at is not null
  );
$$;

revoke execute on function app.admin_is_locked(uuid) from public, anon, authenticated;
grant execute on function app.admin_is_locked(uuid) to authenticated;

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
    and not app.admin_is_locked((select auth.uid())),
    false
  );
$$;

create or replace function app.is_verified_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    app.is_admin()
    and exists (
      select 1
      from public.admin_server_verifications v
      where v.user_id = (select auth.uid())
        and v.expires_at > clock_timestamp()
    ),
    false
  );
$$;

revoke execute on function app.is_verified_admin() from public, anon, authenticated;
grant execute on function app.is_verified_admin() to authenticated;

create or replace function public.record_admin_server_verification(p_nonce text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_nonce_hash text;
begin
  if v_user_id is null
    or not app.is_admin()
    or p_nonce is null
    or length(p_nonce) < 32
  then
    return false;
  end if;

  v_nonce_hash := encode(digest(convert_to(p_nonce, 'UTF8'), 'sha256'), 'hex');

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

  insert into public.admin_server_verifications(user_id, verified_at, expires_at)
  values (v_user_id, clock_timestamp(), clock_timestamp() + interval '12 hours')
  on conflict (user_id) do update
  set verified_at = excluded.verified_at,
      expires_at = excluded.expires_at;

  return true;
end;
$$;

revoke execute on function public.record_admin_server_verification(text) from public, anon;
grant execute on function public.record_admin_server_verification(text) to authenticated;

drop policy if exists "products_manage_by_area" on public.products;
create policy "products_manage_by_area" on public.products
  for all to authenticated
  using (
    app.is_verified_admin()
    or app.current_role() = area
  )
  with check (
    (app.is_verified_admin() or app.current_role() = area)
    and (
      category_id is null
      or exists (
        select 1
        from public.categories c
        where c.id = category_id
          and c.area = products.area
      )
    )
  );

create or replace function public.prevent_physical_product_delete()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'Los productos se eliminan de forma lógica.'
    using errcode = '42501';
  return old;
end;
$$;

drop trigger if exists products_prevent_physical_delete on public.products;
create trigger products_prevent_physical_delete
  before delete on public.products
  for each row execute function public.prevent_physical_product_delete();