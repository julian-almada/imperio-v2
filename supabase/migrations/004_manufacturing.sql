begin;

create table public.imperio_v2_manufacturing (
  project_id uuid primary key,
  company_id uuid not null,
  material_cost numeric(14,2) not null check (material_cost >= 0),
  sale_amount numeric(14,2) not null check (sale_amount >= 0),
  received_amount numeric(14,2) not null check (received_amount between 0 and sale_amount),
  confirmed_at timestamptz not null default now(),
  foreign key (company_id, project_id) references public.imperio_v2_projects(company_id, id)
);
alter table public.imperio_v2_manufacturing enable row level security;
revoke all on public.imperio_v2_manufacturing from anon, authenticated;
grant select on public.imperio_v2_manufacturing to authenticated;
create policy manufacturing_owner_read on public.imperio_v2_manufacturing for select to authenticated
using (public.imperio_v2_role(company_id) = 'owner');

create function public.imperio_v2_confirm_manufacturing(
  p_company uuid, p_project uuid, p_cost numeric, p_sale numeric, p_received numeric, p_materials jsonb
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.imperio_v2_role(p_company) is distinct from 'owner' then
    raise exception 'Solo el propietario puede confirmar fabricacion y cobro.';
  end if;
  if p_materials is null or jsonb_typeof(p_materials) <> 'array' then
    raise exception 'Lista de materiales invalida.';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_materials) as m(item_id uuid, quantity numeric(14,3))
    where m.item_id is null or m.quantity is null or m.quantity <= 0) then
    raise exception 'Las cantidades deben ser positivas.';
  end if;

  insert into public.imperio_v2_manufacturing (company_id, project_id, material_cost, sale_amount, received_amount)
    values (p_company, p_project, p_cost, p_sale, p_received)
    on conflict (project_id) do nothing;
  if not found then raise exception 'Este proyecto ya tiene una fabricacion confirmada.'; end if;

  insert into public.imperio_v2_stock_moves (company_id, project_id, item_id, quantity, note)
    select p_company, p_project, m.item_id, -sum(m.quantity), 'Fabricacion confirmada'
    from jsonb_to_recordset(p_materials) as m(item_id uuid, quantity numeric(14,3))
    group by m.item_id;
  if p_received > 0 then
    insert into public.imperio_v2_finance_entries (company_id, project_id, kind, amount, description)
      values (p_company, p_project, 'income', p_received, 'Cobro al confirmar fabricacion');
  end if;
end;
$$;
revoke all on function public.imperio_v2_confirm_manufacturing(uuid, uuid, numeric, numeric, numeric, jsonb) from public;
grant execute on function public.imperio_v2_confirm_manufacturing(uuid, uuid, numeric, numeric, numeric, jsonb) to authenticated;
commit;
