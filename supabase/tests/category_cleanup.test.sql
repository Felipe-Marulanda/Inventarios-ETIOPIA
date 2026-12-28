begin;

select plan(5);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data
) values (
  '10000000-0000-0000-0000-000000000011',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'category-test@example.test', '',
  now(), now(), now(),
  '{"provider":"email","providers":["email"]}', '{"name":"Cocina"}'
);

update public.profiles
set role = 'cocina'
where id = '10000000-0000-0000-0000-000000000011';

insert into public.categories (id, area, name)
values
  ('20000000-0000-0000-0000-000000000011', 'cocina', 'Categoría compartida'),
  ('20000000-0000-0000-0000-000000000012', 'cocina', 'Categoría protegida');

insert into public.products (id, area, category_id, name, active)
values
  (
    '30000000-0000-0000-0000-000000000011',
    'cocina', '20000000-0000-0000-0000-000000000011', 'Producto activo', true
  ),
  (
    '30000000-0000-0000-0000-000000000012',
    'cocina', '20000000-0000-0000-0000-000000000011', 'Producto archivado', false
  ),
  (
    '30000000-0000-0000-0000-000000000013',
    'cocina', '20000000-0000-0000-0000-000000000012', 'Producto protegido', true
  );

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"10000000-0000-0000-0000-000000000011","role":"authenticated","aal":"aal1","aud":"authenticated"}',
  true
);
select set_config(
  'request.jwt.claim.sub',
  '10000000-0000-0000-0000-000000000011',
  true
);

update public.products
set category_id = null
where id = '30000000-0000-0000-0000-000000000011';
select is(
  (
    select count(*)::integer
    from public.categories
    where id = '20000000-0000-0000-0000-000000000011'
  ),
  1,
  'mantiene la categoría mientras un producto archivado la use'
);

update public.products
set category_id = null
where id = '30000000-0000-0000-0000-000000000012';
select is(
  (
    select count(*)::integer
    from public.categories
    where id = '20000000-0000-0000-0000-000000000011'
  ),
  0,
  'elimina la categoría cuando ya no tiene productos'
);

select throws_ok(
  $$delete from public.categories where id = '20000000-0000-0000-0000-000000000012'$$,
  '23503',
  null,
  'la clave foránea impide borrar una categoría que todavía tiene productos'
);
select is(
  (
    select count(*)::integer
    from public.products
    where id = '30000000-0000-0000-0000-000000000013'
  ),
  1,
  'el intento de borrar la categoría no borra el producto'
);

update public.products
set active = false
where id = '30000000-0000-0000-0000-000000000013';
select is(
  (
    select count(*)::integer
    from public.categories
    where id = '20000000-0000-0000-0000-000000000012'
  ),
  1,
  'archivar el último producto no elimina su categoría'
);

select * from finish();
rollback;
