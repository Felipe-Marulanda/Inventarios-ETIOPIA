begin;

select plan(7);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data
) values
  (
    '40000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'scale-kitchen@example.test', '',
    now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"name":"Cocina"}'
  ),
  (
    '40000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'scale-admin@example.test', '',
    now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"name":"Admin"}'
  );

update public.profiles set role = 'cocina'
where id = '40000000-0000-0000-0000-000000000001';
update public.profiles set role = 'admin'
where id = '40000000-0000-0000-0000-000000000002';

insert into public.categories (id, area, name)
values
  ('41000000-0000-0000-0000-000000000001', 'cocina', 'Preparados'),
  ('41000000-0000-0000-0000-000000000002', 'bar', 'Bar prueba');

insert into public.products (
  id, area, category_id, name, measurement_type, scale_minimum
) values
  (
    '42000000-0000-0000-0000-000000000001',
    'cocina',
    '41000000-0000-0000-0000-000000000001',
    'Guiso/ahogado',
    'scale',
    2
  ),
  (
    '42000000-0000-0000-0000-000000000002',
    'bar',
    '41000000-0000-0000-0000-000000000002',
    'Cerveza',
    'units',
    null
  );

select is(
  (select measurement_type from public.products where id = '42000000-0000-0000-0000-000000000001'),
  'scale',
  'los productos escalados usan el tipo scale'
);
select is(
  (select scale_minimum from public.products where id = '42000000-0000-0000-0000-000000000001'),
  2,
  'el mínimo puede guardarse como nivel'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"40000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1","aud":"authenticated"}',
  true
);
select set_config('request.jwt.claim.sub', '40000000-0000-0000-0000-000000000001', true);

select lives_ok(
  $$update public.products set scale_minimum = 3
    where id = '42000000-0000-0000-0000-000000000001'$$,
  'cocina puede editar su producto escalado'
);
select throws_ok(
  $$update public.products set active = false
    where id = '42000000-0000-0000-0000-000000000002'$$,
  '42501',
  null,
  'cocina no puede eliminar un producto de bar'
);
select throws_ok(
  $$delete from public.products
    where id = '42000000-0000-0000-0000-000000000001'$$,
  '42501',
  null,
  'el borrado físico queda bloqueado'
);
select lives_ok(
  $$update public.products set active = false
    where id = '42000000-0000-0000-0000-000000000001'$$,
  'el borrado lógico conserva el producto'
);

reset role;
insert into public.admin_verification_state(user_id, failed_attempts, locked_at)
values (
  '40000000-0000-0000-0000-000000000002',
  3,
  clock_timestamp()
);
select set_config(
  'request.jwt.claims',
  '{"sub":"40000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2","aud":"authenticated"}',
  true
);
select set_config('request.jwt.claim.sub', '40000000-0000-0000-0000-000000000002', true);
set local role authenticated;
select is(
  app.is_admin(),
  false,
  'aal2 solo no habilita administración si la cuenta está bloqueada'
);

select * from finish();
rollback;
