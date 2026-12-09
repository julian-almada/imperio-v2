begin;

alter table public.imperio_v2_projects
  add column if not exists archived_at timestamptz;

create or replace function public.imperio_v2_archive_project(p_company uuid, p_project uuid, p_revision integer)
returns table(id uuid)
language sql
security definer
set search_path = ''
as $$
  update public.imperio_v2_projects as project
  set archived_at = now(), updated_at = now(), revision = project.revision + 1
  where project.company_id = p_company and project.id = p_project
    and project.revision = p_revision and project.archived_at is null
    and public.imperio_v2_role(p_company) in ('owner', 'editor')
  returning project.id;
$$;

revoke all on function public.imperio_v2_archive_project(uuid, uuid, integer) from public;
grant execute on function public.imperio_v2_archive_project(uuid, uuid, integer) to authenticated;

create or replace function public.imperio_v2_save_project(
  p_company uuid, p_project uuid, p_revision integer, p_name text, p_data jsonb
)
returns setof public.imperio_v2_projects
language sql
security definer
set search_path = ''
as $$
  update public.imperio_v2_projects
  set name = p_name, data = p_data, revision = revision + 1, updated_at = now()
  where company_id = p_company and id = p_project
    and revision = p_revision and archived_at is null
    and public.imperio_v2_role(p_company) in ('owner', 'editor')
  returning *;
$$;

commit;
