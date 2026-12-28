grant usage on schema app to authenticated;

create or replace function app.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    app.current_role() = 'admin'
    and (select auth.jwt() ->> 'aal') = 'aal2',
    false
  );
$$;

create or replace function public.handle_new_profile()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.profiles(id, name, role, active)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    coalesce((new.raw_app_meta_data->>'role')::public.user_role, 'mesero'),
    true
  );
  return new;
end;
$$;

revoke execute on function public.handle_new_profile()
  from public, anon, authenticated;
grant execute on function public.handle_new_profile() to supabase_auth_admin;
grant insert on public.profiles to supabase_auth_admin;

drop policy if exists "profiles_auth_insert" on public.profiles;
create policy "profiles_auth_insert" on public.profiles
  for insert to supabase_auth_admin
  with check (true);

drop policy if exists "profiles_read_own_or_admin" on public.profiles;
create policy "profiles_read_own_or_admin" on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or app.is_admin()
    or (
      app.current_role() <> 'admin'
      and role::text = app.current_role()
    )
  );

drop policy if exists "categories_read" on public.categories;
create policy "categories_read" on public.categories
  for select to authenticated
  using (app.is_admin() or app.current_role() = area);

drop policy if exists "products_read" on public.products;
create policy "products_read" on public.products
  for select to authenticated
  using (app.is_admin() or app.current_role() = area);

drop policy if exists "products_manage_by_area" on public.products;
create policy "products_manage_by_area" on public.products
  for all to authenticated
  using (app.is_admin() or app.current_role() = area)
  with check (
    (app.is_admin() or app.current_role() = area)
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