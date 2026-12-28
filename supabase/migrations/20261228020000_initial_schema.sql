create extension if not exists pgcrypto;

do $$ begin
  create type user_role as enum ('admin', 'cocina', 'bar', 'mesero');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type inventory_status as enum ('open', 'closed');
exception when duplicate_object then null;
end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  role user_role not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  area text not null,
  name text not null,
  sort_order integer not null default 0,
  active boolean not null default true,
  unique (area, name)
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  area text not null,
  category_id uuid references public.categories(id),
  name text not null,
  supplier text,
  unit text not null default 'unidad',
  minimum numeric,
  order_name text,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.inventory_sessions (
  id uuid primary key default gen_random_uuid(),
  area text not null,
  owner_id uuid not null references auth.users(id),
  turn_date date not null,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  status inventory_status not null default 'open',
  summary text,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.inventory_entries (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.inventory_sessions(id) on delete cascade,
  product_id uuid references public.products(id),
  product_snapshot jsonb not null,
  quantity numeric not null default 0,
  entry_status text not null default 'igual',
  action text,
  novelty text,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now(),
  unique (session_id, product_id)
);

create table if not exists public.inventory_audit (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.inventory_sessions(id) on delete set null,
  changed_by uuid not null references auth.users(id),
  change_type text not null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists inventory_sessions_area_status_idx
  on public.inventory_sessions(area, status, turn_date desc);
create index if not exists inventory_entries_session_idx
  on public.inventory_entries(session_id, sort_order);

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.inventory_sessions enable row level security;
alter table public.inventory_entries enable row level security;
alter table public.inventory_audit enable row level security;

create schema if not exists app;

create or replace function app.current_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.role::text
  from public.profiles p
  where p.id = (select auth.uid())
    and p.active = true
  limit 1;
$$;

revoke execute on function app.current_role() from public, anon, authenticated;
grant execute on function app.current_role() to authenticated;

create or replace function app.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(app.current_role() = 'admin', false);
$$;

revoke execute on function app.is_admin() from public, anon, authenticated;
grant execute on function app.is_admin() to authenticated;

-- Profiles
create policy "profiles_read_own_or_admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or app.is_admin());

create policy "profiles_admin_update" on public.profiles
  for update to authenticated
  using (app.is_admin())
  with check (app.is_admin());

-- Categories
create policy "categories_read" on public.categories
  for select to authenticated using (active = true or app.is_admin());

create policy "categories_manage_by_area" on public.categories
  for all to authenticated
  using (
    app.is_admin()
    or (
      app.current_role() = area
      and app.current_role() <> 'admin'
    )
  )
  with check (
    app.is_admin()
    or app.current_role() = area
  );

-- Products
create policy "products_read" on public.products
  for select to authenticated using (active = true or app.is_admin());

create policy "products_manage_by_area" on public.products
  for all to authenticated
  using (app.is_admin() or app.current_role() = area)
  with check (app.is_admin() or app.current_role() = area);

-- Sessions
create policy "sessions_read" on public.inventory_sessions
  for select to authenticated
  using (
    app.is_admin()
    or owner_id = (select auth.uid())
  );

create policy "sessions_insert" on public.inventory_sessions
  for insert to authenticated
  with check (
    app.is_admin()
    or (
      owner_id = (select auth.uid())
      and app.current_role() = area
    )
  );

create policy "sessions_update" on public.inventory_sessions
  for update to authenticated
  using (
    app.is_admin()
    or (owner_id = (select auth.uid()) and status = 'open')
  )
  with check (
    app.is_admin()
    or (owner_id = (select auth.uid()) and app.current_role() = area)
  );

-- Entries
create policy "entries_read" on public.inventory_entries
  for select to authenticated
  using (
    exists (
      select 1 from public.inventory_sessions s
      where s.id = session_id
        and (app.is_admin() or s.owner_id = (select auth.uid()))
    )
  );

create policy "entries_write" on public.inventory_entries
  for all to authenticated
  using (
    exists (
      select 1 from public.inventory_sessions s
      where s.id = session_id
        and (
          app.is_admin()
          or (s.owner_id = (select auth.uid()) and s.status = 'open')
        )
    )
  )
  with check (
    exists (
      select 1 from public.inventory_sessions s
      where s.id = session_id
        and (
          app.is_admin()
          or (s.owner_id = (select auth.uid()) and s.status = 'open')
        )
    )
  );

-- Audit
create policy "audit_read" on public.inventory_audit
  for select to authenticated
  using (
    app.is_admin()
    or exists (
      select 1 from public.inventory_sessions s
      where s.id = session_id
        and s.owner_id = (select auth.uid())
    )
  );

create policy "audit_insert" on public.inventory_audit
  for insert to authenticated
  with check (
    changed_by = (select auth.uid())
    and (
      app.is_admin()
      or exists (
        select 1 from public.inventory_sessions s
        where s.id = session_id
          and s.owner_id = (select auth.uid())
      )
    )
  );

create or replace function public.handle_new_profile()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  insert into public.profiles(id, name, role, active)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    coalesce((new.raw_app_meta_data->>'role')::user_role, 'mesero'),
    true
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_profile();

create or replace function public.enforce_closed_session()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if old.status = 'closed' and app.is_admin() = false then
    raise exception 'Este inventario ya fue cerrado';
  end if;
  return new;
end;
$$;

drop trigger if exists inventory_sessions_closed_guard on public.inventory_sessions;
create trigger inventory_sessions_closed_guard
  before update on public.inventory_sessions
  for each row execute function public.enforce_closed_session();
