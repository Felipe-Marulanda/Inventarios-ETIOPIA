create unique index if not exists products_area_name_uidx
  on public.products(area, name);

insert into public.categories(area, name, sort_order)
values
  ('cocina', 'Porcionado', 1),
  ('cocina', 'Preparados', 2),
  ('cocina', 'Fruver', 3),
  ('cocina', 'Paquetes', 4),
  ('cocina', 'Aseo y empaque', 5)
on conflict (area, name) do update set sort_order = excluded.sort_order;

with c as (select id from public.categories where area = 'cocina' and name = 'Porcionado')
insert into public.products(area, category_id, name, supplier, unit, minimum, order_name, sort_order)
select 'cocina', c.id, v.name, v.supplier, 'unidad', v.minimum,
       case v.name
         when 'Maduritos' then 'Maduro'
         when 'Paquete de francesa' then 'Papa francesa'
         else v.name
       end,
       v.sort_order
from c
cross join (
  values
    ('Dedos de queso', 'Paquetes', 2::numeric, 1),
    ('Pollo tender', 'Carnes', null, 2),
    ('Empanadas', 'Paquetes', 1::numeric, 3),
    ('Chorizos', 'Carnes', 3::numeric, 4),
    ('Salmón', 'Carnes', null, 5),
    ('Baby', 'Carnes', 2::numeric, 6),
    ('Churrasco', 'Carnes', 2::numeric, 7),
    ('Punta', 'Carnes', 3::numeric, 8),
    ('Filete de pollo', 'Carnes', null, 9),
    ('Filete de cerdo', 'Carnes', 3::numeric, 10),
    ('Filete de res', 'Carnes', 3::numeric, 11),
    ('Chicharrón', 'Carnes', 3::numeric, 12),
    ('Costilla', 'Carnes', 3::numeric, 13),
    ('Paquete de francesa', 'Paquetes', 5::numeric, 14),
    ('Paquete de yuca', 'Fruver', 2::numeric, 15),
    ('Bolsa de pasta', 'Paquetes', null, 16),
    ('Mix de mariscos', 'Carnes', null, 17),
    ('Tostadas de ajo', 'Paquetes', 1::numeric, 18),
    ('Hamburguesas de res', 'Carnes', 4::numeric, 19),
    ('Hamburguesas de pollo', 'Carnes', 2::numeric, 20),
    ('Nachos', 'Paquetes', 1::numeric, 21),
    ('Carne desmechada', 'Carnes', 5::numeric, 22),
    ('Salchicha', 'Carnes', 3::numeric, 23),
    ('Costilla roja', 'Carnes', 4::numeric, 24),
    ('Tortillas tacos', 'Paquetes', 8::numeric, 25),
    ('Tortillas burrito', 'Paquetes', 2::numeric, 26),
    ('Maduritos', 'Fruver', 2::numeric, 27),
    ('Panes de hamburguesa', 'Paquetes', 5::numeric, 28)
) as v(name, supplier, minimum, sort_order)
on conflict do nothing;

with c as (select id from public.categories where area = 'cocina' and name = 'Preparados')
insert into public.products(area, category_id, name, supplier, unit, minimum, order_name, sort_order)
select 'cocina', c.id, v.name, null, 'unidad', null, v.name, v.sort_order
from c cross join (
  values
    ('Patacones', 1), ('Guiso/ahogado', 2), ('Papa cocinada', 3),
    ('Ensalada', 4), ('Pico de gallo', 5), ('Salsa verde', 6),
    ('Chimichurri', 7), ('Vinagreta', 8), ('Ceviche', 9), ('Birria', 10)
) as v(name, sort_order)
on conflict do nothing;

with c as (select id from public.categories where area = 'cocina' and name = 'Fruver')
insert into public.products(area, category_id, name, supplier, unit, minimum, order_name, sort_order)
select 'cocina', c.id, v.name, 'Fruver', 'unidad', null, v.name, v.sort_order
from c cross join (
  values
    ('Papa amarilla', 1), ('Papa parda', 2), ('Maduro huallabo', 3),
    ('Piña', 4), ('Batavia', 5), ('Lechuga crespa', 6),
    ('Zanahoria', 7), ('Pepino', 8), ('Tomate rojo', 9),
    ('Tomate verde', 10), ('Cebolla blanca', 11), ('Cebolla morada', 12),
    ('Cebolla larga', 13), ('Cilantro', 14), ('Perejil', 15),
    ('Maracuyá', 16), ('Chiles/ají', 17), ('Pimentón', 18),
    ('Plátano verde', 19), ('Aguacate', 20), ('Ajo cabeza', 21)
) as v(name, sort_order)
on conflict do nothing;

with c as (select id from public.categories where area = 'cocina' and name = 'Paquetes')
insert into public.products(area, category_id, name, supplier, unit, minimum, order_name, sort_order)
select 'cocina', c.id, v.name, 'Paquetes', 'unidad', null,
       case v.name when 'Pasta' then 'Pasta' else v.name end,
       v.sort_order
from c cross join (
  values
    ('Dulce de leche', 1), ('Miel', 2), ('Salsa bechamel', 3),
    ('Salsa boloñesa', 4), ('Tocineta', 5), ('Queso en bloque', 6),
    ('Queso parmesano', 7), ('Jamón', 8), ('Orégano', 9),
    ('Laurel', 10), ('Clavos de olor', 11), ('Panko', 12),
    ('Salsa BBQ', 13), ('Salsa leña', 14), ('Salsa roja', 15),
    ('Salsa de maíz', 16), ('Salsa cheddar', 17)
) as v(name, sort_order)
on conflict do nothing;

with c as (select id from public.categories where area = 'cocina' and name = 'Aseo y empaque')
insert into public.products(area, category_id, name, supplier, unit, minimum, order_name, sort_order)
select 'cocina', c.id, v.name, 'Aseo y empaque', 'unidad', null, v.name, v.sort_order
from c cross join (
  values
    ('Papel parafinado', 1), ('Límpido', 2), ('Desengrasante', 3),
    ('Trapos de limpieza', 4), ('Guantes de cocina', 5)
) as v(name, sort_order)
on conflict do nothing;

create or replace function public.retain_closed_inventory()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.status = 'closed' and (old.status is distinct from 'closed') then
    delete from public.inventory_sessions
    where id in (
      select id
      from public.inventory_sessions
      where area = new.area
        and status = 'closed'
      order by closed_at desc nulls last, created_at desc
      offset 10
    );

    insert into public.inventory_audit(
      session_id, changed_by, change_type, before_data, after_data
    ) values (
      new.id, (select auth.uid()), 'closed', to_jsonb(old), to_jsonb(new)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists inventory_retention on public.inventory_sessions;
create trigger inventory_retention
  after update on public.inventory_sessions
  for each row execute function public.retain_closed_inventory();
