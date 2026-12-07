begin;

create function public.imperio_v2_save_project(
  p_company uuid, p_project uuid, p_revision integer,
  p_name text, p_data jsonb
)
returns setof public.imperio_v2_projects
language sql
security definer
set search_path = ''
as $$
  update public.imperio_v2_projects
  set name = p_name, data = p_data,
      revision = revision + 1, updated_at = now()
  where company_id = p_company and id = p_project
    and revision = p_revision
    and public.imperio_v2_role(p_company) in ('owner', 'editor')
  returning *;
$$;

revoke all on function public.imperio_v2_save_project(uuid, uuid, integer, text, jsonb) from public;
grant execute on function public.imperio_v2_save_project(uuid, uuid, integer, text, jsonb) to authenticated;
revoke update (name, data, revision, updated_at) on public.imperio_v2_projects from authenticated;

commit;
