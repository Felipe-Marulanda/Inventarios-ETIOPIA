alter table public.inventory_entries
  alter column quantity drop default,
  alter column quantity drop not null;

alter table public.inventory_entries
  add column quantity_source text not null default 'legacy_unknown';

update public.inventory_entries
set quantity_source = case
  when quantity is not null and quantity <> 0 then 'legacy'
  else 'legacy_unknown'
end;

alter table public.inventory_entries
  add constraint inventory_entries_quantity_source_check
  check (
    (quantity_source = 'none' and quantity is null)
    or (quantity_source = 'legacy_unknown' and quantity = 0)
    or (
      quantity_source in ('entered', 'carried', 'legacy')
      and quantity is not null
    )
  );

alter table public.inventory_sessions
  add column whatsapp_message text;

create index inventory_sessions_area_closed_idx
  on public.inventory_sessions (area, closed_at desc, id desc)
  where status = 'closed';

create index inventory_entries_latest_quantity_idx
  on public.inventory_entries (product_id, session_id)
  where quantity_source in ('entered', 'carried', 'legacy');

create or replace function app.mark_legacy_inventory_quantity()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
    and new.quantity_source = 'legacy_unknown'
    and new.quantity <> 0
  then
    new.quantity_source = 'legacy';
  elsif tg_op = 'UPDATE'
    and new.updated_at is not distinct from old.updated_at
    and new.quantity is distinct from old.quantity
  then
    new.quantity_source = case
      when new.quantity = 0 then 'legacy_unknown'
      else 'legacy'
    end;
  end if;
  return new;
end;
$$;

create trigger inventory_entries_legacy_quantity_source
  before insert or update of quantity on public.inventory_entries
  for each row execute function app.mark_legacy_inventory_quantity();

create or replace function public.correct_inventory_session(
  p_session_id uuid,
  p_entries jsonb,
  p_summary text,
  p_notes text,
  p_expected_whatsapp_message text,
  p_whatsapp_message text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_session public.inventory_sessions%rowtype;
  v_current public.inventory_entries%rowtype;
  v_entry record;
  v_entry_count integer;
  v_input_count integer;
  v_unique_count integer;
  v_before_entries jsonb;
  v_after_entries jsonb;
  v_before jsonb;
  v_after jsonb;
begin
  if not coalesce(app.is_admin(), false)
    or coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
  then
    raise exception 'Esta acción requiere una cuenta administradora con verificación en dos pasos.'
      using errcode = '42501';
  end if;

  if p_entries is null or jsonb_typeof(p_entries) <> 'array' then
    raise exception 'Las entradas de corrección no son válidas.'
      using errcode = '22023';
  end if;

  if length(p_summary) > 2000 or length(p_notes) > 2000 then
    raise exception 'El resumen o la nota supera el límite permitido.'
      using errcode = '22023';
  end if;

  select *
  into v_session
  from public.inventory_sessions
  where id = p_session_id
  for update;

  if not found or v_session.status <> 'closed' then
    raise exception 'El inventario cerrado no existe.'
      using errcode = '22023';
  end if;

  if v_session.whatsapp_message is distinct from p_expected_whatsapp_message then
    raise exception 'El cierre cambió mientras se editaba. Recarga e inténtalo de nuevo.'
      using errcode = '40001';
  end if;

  perform 1
  from public.inventory_entries
  where session_id = p_session_id
  order by id
  for update;

  select count(*)::integer
  into v_entry_count
  from public.inventory_entries
  where session_id = p_session_id;

  select count(*)::integer, count(distinct item.id)::integer
  into v_input_count, v_unique_count
  from jsonb_to_recordset(p_entries) as item(
    id uuid,
    expected_updated_at timestamptz,
    quantity numeric,
    quantity_source text,
    action text,
    novelty text
  );

  if v_input_count <> v_entry_count or v_input_count <> v_unique_count then
    raise exception 'Las entradas del cierre cambiaron. Recarga e inténtalo de nuevo.'
      using errcode = '40001';
  end if;

  select coalesce(jsonb_agg(to_jsonb(entry) order by entry.id), '[]'::jsonb)
  into v_before_entries
  from public.inventory_entries as entry
  where entry.session_id = p_session_id;

  v_before := jsonb_build_object(
    'summary', v_session.summary,
    'notes', v_session.notes,
    'whatsapp_message', v_session.whatsapp_message,
    'entries', v_before_entries
  );

  for v_entry in
    select *
    from jsonb_to_recordset(p_entries) as item(
      id uuid,
      expected_updated_at timestamptz,
      quantity numeric,
      quantity_source text,
      action text,
      novelty text
    )
    order by item.id
  loop
    select *
    into v_current
    from public.inventory_entries
    where id = v_entry.id
      and session_id = p_session_id
    for update;

    if not found
      or v_current.updated_at is distinct from v_entry.expected_updated_at
    then
      raise exception 'Una entrada cambió mientras se editaba. Recarga e inténtalo de nuevo.'
        using errcode = '40001';
    end if;

    if v_entry.quantity_source is null or v_entry.quantity_source not in (
      'entered', 'carried', 'legacy', 'legacy_unknown', 'none'
    ) then
      raise exception 'El origen de una cantidad no es válido.'
        using errcode = '22023';
    end if;

    if (v_entry.quantity_source = 'none' and v_entry.quantity is not null)
      or (
        v_entry.quantity_source = 'legacy_unknown'
        and v_entry.quantity is distinct from 0
      )
      or (
        v_entry.quantity_source in ('entered', 'carried', 'legacy')
        and v_entry.quantity is null
      )
      or (v_entry.quantity is not null and (
        v_entry.quantity < 0 or v_entry.quantity > 1000000
      ))
    then
      raise exception 'Una cantidad no es válida.'
        using errcode = '22023';
    end if;

    if v_entry.action is null or v_entry.action not in (
      'Igual', 'Hay', 'Poco', 'No hay', 'Pedir', 'Hacer', 'Por porcionar'
    ) then
      raise exception 'Un estado de inventario no es válido.'
        using errcode = '22023';
    end if;

    if length(v_entry.novelty) > 500 then
      raise exception 'Una novedad supera el límite permitido.'
        using errcode = '22023';
    end if;

    if v_current.quantity is distinct from v_entry.quantity
      or v_current.quantity_source is distinct from v_entry.quantity_source
      or v_current.entry_status is distinct from v_entry.action
      or v_current.action is distinct from v_entry.action
      or v_current.novelty is distinct from v_entry.novelty
    then
      update public.inventory_entries
      set quantity = v_entry.quantity,
          quantity_source = v_entry.quantity_source,
          entry_status = v_entry.action,
          action = v_entry.action,
          novelty = v_entry.novelty,
          updated_at = clock_timestamp()
      where id = v_entry.id
        and session_id = p_session_id;
    end if;
  end loop;

  update public.inventory_sessions
  set summary = p_summary,
      notes = p_notes,
      whatsapp_message = p_whatsapp_message
  where id = p_session_id;

  select coalesce(jsonb_agg(to_jsonb(entry) order by entry.id), '[]'::jsonb)
  into v_after_entries
  from public.inventory_entries as entry
  where entry.session_id = p_session_id;

  v_after := jsonb_build_object(
    'summary', p_summary,
    'notes', p_notes,
    'whatsapp_message', p_whatsapp_message,
    'entries', v_after_entries
  );

  if v_before is distinct from v_after then
    insert into public.inventory_audit(
      session_id,
      changed_by,
      change_type,
      before_data,
      after_data
    )
    values (
      p_session_id,
      (select auth.uid()),
      'admin_corrected',
      v_before,
      v_after
    );
  end if;
end;
$$;

revoke execute on function public.correct_inventory_session(
  uuid, jsonb, text, text, text, text
) from public, anon;

grant execute on function public.correct_inventory_session(
  uuid, jsonb, text, text, text, text
) to authenticated;