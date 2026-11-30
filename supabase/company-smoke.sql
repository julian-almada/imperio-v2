-- Run only on the staging database after migrations 001-004.
begin;
insert into auth.users (id, email) values
 ('10000000-0000-4000-8000-000000000001', 'qa-owner@example.invalid'),
 ('10000000-0000-4000-8000-000000000002', 'qa-editor@example.invalid'),
 ('10000000-0000-4000-8000-000000000003', 'qa-viewer@example.invalid'),
 ('10000000-0000-4000-8000-000000000004', 'qa-outsider@example.invalid');
insert into public.imperio_v2_companies (id, name)
values ('20000000-0000-4000-8000-000000000001', 'QA staging');
insert into public.imperio_v2_members (company_id, user_id, role)
select '20000000-0000-4000-8000-000000000001', id, role
from (values
 ('10000000-0000-4000-8000-000000000001'::uuid, 'owner'),
 ('10000000-0000-4000-8000-000000000002'::uuid, 'editor'),
 ('10000000-0000-4000-8000-000000000003'::uuid, 'viewer')
) as members(id, role);

set local role authenticated;
do $$
declare
  c constant uuid := '20000000-0000-4000-8000-000000000001';
  owner_id constant uuid := '10000000-0000-4000-8000-000000000001';
  editor_id constant uuid := '10000000-0000-4000-8000-000000000002';
  p uuid;
  stock uuid;
  materials jsonb;
  photo constant jsonb := '{"surveyPhotos":{"photo":"data:image/png;base64,AA=="}}';
begin
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  insert into public.imperio_v2_projects (company_id, name, data)
    values (c, 'QA project', photo) returning id into p;
  insert into public.imperio_v2_finance_entries (company_id, project_id, kind, amount, description)
    values (c, p, 'expense', 100, 'QA purchase'), (c, p, 'income', 200, 'QA payment');
  insert into public.imperio_v2_messages (company_id, recipient_id, body)
    values (c, editor_id, 'QA private'), (c, null, 'QA general');

  perform set_config('request.jwt.claim.sub', editor_id::text, true);
  assert (select count(*) from public.imperio_v2_messages where company_id = c) = 2;
  assert (select count(*) from public.imperio_v2_save_project(c, p, 1, 'QA edited', photo)) = 1;
  assert (select count(*) from public.imperio_v2_finance_entries where company_id = c) = 0;
  insert into public.imperio_v2_stock_items (company_id, name, unit)
    values (c, 'QA material', 'u') returning id into stock;
  insert into public.imperio_v2_stock_moves (company_id, item_id, project_id, quantity)
    values (c, stock, p, 10), (c, stock, p, -3);

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  assert (select count(*) from public.imperio_v2_save_project(c, p, 1, 'QA stale', '{}')) = 0;
  assert (select count(*) from public.imperio_v2_finance_entries where company_id = c and project_id = p) = 2;
  assert (select sum(quantity) from public.imperio_v2_stock_moves where company_id = c and project_id = p) = 7;
  materials := jsonb_build_array(jsonb_build_object('item_id', stock, 'quantity', 2));
  perform public.imperio_v2_confirm_manufacturing(c, p, 100, 300, 120, materials);
  begin
    perform public.imperio_v2_confirm_manufacturing(c, p, 100, 300, 120, materials);
    raise exception 'QA expected a duplicate rejection';
  exception when raise_exception then
    if sqlerrm not like '%ya tiene una fabricacion confirmada%' then raise; end if;
  end;
  assert (select count(*) from public.imperio_v2_manufacturing where company_id = c and project_id = p) = 1;
  assert (select sum(quantity) from public.imperio_v2_stock_moves where company_id = c and project_id = p) = 5;
  assert (select count(*) from public.imperio_v2_finance_entries where company_id = c and project_id = p and amount = 120) = 1;

  perform set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
  assert (select count(*) from public.imperio_v2_messages where company_id = c) = 1;
  assert (select data from public.imperio_v2_projects where id = p) = photo;
  assert (select count(*) from public.imperio_v2_save_project(c, p, 2, 'QA viewer', '{}')) = 0;
  begin
    insert into public.imperio_v2_stock_moves (company_id, item_id, project_id, quantity)
      values (c, stock, p, 1);
    raise exception 'Viewer unexpectedly added stock';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', true);
  assert (select count(*) from public.imperio_v2_projects where company_id = c) = 0;
  assert (select count(*) from public.imperio_v2_messages where company_id = c) = 0;
  assert (select count(*) from public.imperio_v2_company_directory(c)) = 0;
end $$;
rollback;
