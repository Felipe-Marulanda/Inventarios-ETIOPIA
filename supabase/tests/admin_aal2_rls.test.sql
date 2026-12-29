begin;

select plan(5);

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data
) values
  (
    '10000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'kitchen-test@example.test', '',
    now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"name":"Cocina"}'
  ),
  (
    '10000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'bar-test@example.test', '',
    now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"name":"Bar"}'
  ),
  (
    '10000000-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'admin-test@example.test', '',
    now(), now(), now(), '{"provider":"email","providers":["email"]}', '{"name":"Admin"}'
  );

update public.profiles set role = 'cocina'
where id = '10000000-0000-0000-0000-000000000001';
update public.profiles set role = 'bar'
where id = '10000000-0000-0000-0000-000000000002';
update public.profiles set role = 'admin'
where id = '10000000-0000-0000-0000-000000000003';

insert into public.categories (id, area, name)
values
  ('20000000-0000-0000-0000-000000000001', 'cocina', 'Prueba cocina'),
  ('20000000-0000-0000-0000-000000000002', 'bar', 'Prueba bar');

insert into public.products (id, area, category_id, name)
values
  (
    '30000000-0000-0000-0000-000000000001',
    'cocina', '20000000-0000-0000-0000-000000000001', 'Producto cocina'
  ),
  (
    '30000000-0000-0000-0000-000000000002',
    'bar', '20000000-0000-0000-0000-000000000002', 'Producto bar'
  );

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"10000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1","aud":"authenticated"}',
  true
);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select is(
  (
    select count(*)::integer
    from public.products
    where id in (
      '30000000-0000-0000-0000-000000000001',
      '30000000-0000-0000-0000-000000000002'
    )
  ),
  1,
  'cocina solo puede leer sus productos'
);
select lives_ok(
  $$insert into public.products (area, name) values ('cocina', 'Producto nuevo')$$,
  'cocina puede crear productos propios'
);
select throws_ok(
  $$insert into public.products (area, name) values ('bar', 'Producto ajeno')$$,
  '42501',
  null,
  'cocina no puede crear productos de otra área'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"10000000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal1","aud":"authenticated"}',
  true
);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
set local role authenticated;
select is(
  (
    select count(*)::integer
    from public.products
    where id in (
      '30000000-0000-0000-0000-000000000001',
      '30000000-0000-0000-0000-000000000002'
    )
  ),
  0,
  'admin en aal1 no ve productos de las áreas'
);

reset role;
insert into public.admin_server_verifications(user_id, expires_at)
values (
  '10000000-0000-0000-0000-000000000003',
  clock_timestamp() + interval '1 hour'
)
on conflict (user_id) do update
set expires_at = excluded.expires_at;
select set_config(
  'request.jwt.claims',
  '{"sub":"10000000-0000-0000-0000-000000000003","role":"authenticated","aal":"aal2","aud":"authenticated"}',
  true
);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);
set local role authenticated;
select is(
  (
    select count(*)::integer
    from public.products
    where id in (
      '30000000-0000-0000-0000-000000000001',
      '30000000-0000-0000-0000-000000000002'
    )
  ),
  2,
  'admin en aal2 ve todas las áreas'
);

select * from finish();
rollback;
