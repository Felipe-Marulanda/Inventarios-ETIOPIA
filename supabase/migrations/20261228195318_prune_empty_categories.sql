create or replace function public.cleanup_unused_product_category()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  category_to_check uuid := old.category_id;
begin
  if tg_op = 'UPDATE'
    and old.category_id is not distinct from new.category_id then
    return new;
  end if;

  if category_to_check is not null then
    perform 1
    from public.categories c
    where c.id = category_to_check
    for update;

    delete from public.categories c
    where c.id = category_to_check
      and not exists (
        select 1
        from public.products p
        where p.category_id = c.id
      );
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger products_cleanup_category_after_update
after update of category_id on public.products
for each row
when (old.category_id is distinct from new.category_id)
execute function public.cleanup_unused_product_category();

create trigger products_cleanup_category_after_delete
after delete on public.products
for each row
execute function public.cleanup_unused_product_category();

delete from public.categories c
where not exists (
  select 1
  from public.products p
  where p.category_id = c.id
);