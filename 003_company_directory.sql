begin;
create function public.imperio_v2_company_directory(p_company uuid)
returns table (user_id uuid, display_name text)
language sql stable security definer set search_path = ''
as $$
  select m.user_id, coalesce(
    nullif(btrim(concat_ws(' ',
      coalesce(u.raw_user_meta_data->>'firstName', u.raw_user_meta_data->>'nombre'),
      coalesce(u.raw_user_meta_data->>'lastName', u.raw_user_meta_data->>'apellido')
    )), ''), 'Integrante'
  )
  from public.imperio_v2_members m
  join auth.users u on u.id = m.user_id
  where m.company_id = p_company and public.imperio_v2_role(p_company) is not null;
$$;
revoke all on function public.imperio_v2_company_directory(uuid) from public;
grant execute on function public.imperio_v2_company_directory(uuid) to authenticated;
commit;
