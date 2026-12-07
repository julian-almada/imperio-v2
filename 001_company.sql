begin;

create table public.imperio_v2_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0)
);

create table public.imperio_v2_members (
  company_id uuid not null references public.imperio_v2_companies(id),
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('owner', 'editor', 'viewer')),
  primary key (company_id, user_id)
);

create function public.imperio_v2_role(company uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select role from public.imperio_v2_members
  where company_id = company and user_id = auth.uid()
$$;
revoke all on function public.imperio_v2_role(uuid) from public;
grant execute on function public.imperio_v2_role(uuid) to authenticated;

create table public.imperio_v2_projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.imperio_v2_companies(id),
  author_id uuid not null default auth.uid() references auth.users(id),
  name text not null,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  unique (company_id, id)
);

create table public.imperio_v2_messages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.imperio_v2_companies(id),
  project_id uuid,
  author_id uuid not null default auth.uid(),
  recipient_id uuid,
  body text not null check (length(btrim(body)) between 1 and 8000),
  created_at timestamptz not null default now(),
  foreign key (company_id, author_id) references public.imperio_v2_members(company_id, user_id),
  foreign key (company_id, recipient_id) references public.imperio_v2_members(company_id, user_id),
  foreign key (company_id, project_id) references public.imperio_v2_projects(company_id, id)
);

create table public.imperio_v2_stock_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.imperio_v2_companies(id),
  name text not null check (length(btrim(name)) > 0),
  unit text not null,
  minimum numeric(14,3) not null default 0 check (minimum >= 0),
  unique (company_id, id)
);

create table public.imperio_v2_stock_moves (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.imperio_v2_companies(id),
  item_id uuid not null,
  project_id uuid,
  author_id uuid not null default auth.uid() references auth.users(id),
  quantity numeric(14,3) not null check (quantity <> 0),
  note text not null default '',
  created_at timestamptz not null default now(),
  foreign key (company_id, item_id) references public.imperio_v2_stock_items(company_id, id),
  foreign key (company_id, project_id) references public.imperio_v2_projects(company_id, id)
);

create table public.imperio_v2_finance_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.imperio_v2_companies(id),
  project_id uuid,
  author_id uuid not null default auth.uid() references auth.users(id),
  kind text not null check (kind in ('income', 'expense')),
  amount numeric(14,2) not null check (amount > 0),
  entry_date date not null default current_date,
  description text not null check (length(btrim(description)) > 0),
  foreign key (company_id, project_id) references public.imperio_v2_projects(company_id, id)
);

alter table public.imperio_v2_companies enable row level security;
alter table public.imperio_v2_members enable row level security;
alter table public.imperio_v2_projects enable row level security;
alter table public.imperio_v2_messages enable row level security;
alter table public.imperio_v2_stock_items enable row level security;
alter table public.imperio_v2_stock_moves enable row level security;
alter table public.imperio_v2_finance_entries enable row level security;

create policy company_read on public.imperio_v2_companies for select to authenticated
using (public.imperio_v2_role(id) is not null);
create policy member_read on public.imperio_v2_members for select to authenticated
using (public.imperio_v2_role(company_id) is not null);
create policy project_read on public.imperio_v2_projects for select to authenticated
using (public.imperio_v2_role(company_id) is not null);
create policy project_create on public.imperio_v2_projects for insert to authenticated
with check (author_id = auth.uid() and public.imperio_v2_role(company_id) in ('owner', 'editor'));
create policy project_edit on public.imperio_v2_projects for update to authenticated
using (public.imperio_v2_role(company_id) in ('owner', 'editor'))
with check (public.imperio_v2_role(company_id) in ('owner', 'editor'));
create policy message_read on public.imperio_v2_messages for select to authenticated
using (public.imperio_v2_role(company_id) is not null
  and (recipient_id is null or recipient_id = auth.uid() or author_id = auth.uid()));
create policy message_send on public.imperio_v2_messages for insert to authenticated
with check (author_id = auth.uid() and public.imperio_v2_role(company_id) in ('owner', 'editor'));
create policy stock_item_read on public.imperio_v2_stock_items for select to authenticated
using (public.imperio_v2_role(company_id) is not null);
create policy stock_item_create on public.imperio_v2_stock_items for insert to authenticated
with check (public.imperio_v2_role(company_id) in ('owner', 'editor'));
create policy stock_item_edit on public.imperio_v2_stock_items for update to authenticated
using (public.imperio_v2_role(company_id) in ('owner', 'editor'))
with check (public.imperio_v2_role(company_id) in ('owner', 'editor'));
create policy stock_move_read on public.imperio_v2_stock_moves for select to authenticated
using (public.imperio_v2_role(company_id) is not null);
create policy stock_move_create on public.imperio_v2_stock_moves for insert to authenticated
with check (author_id = auth.uid() and public.imperio_v2_role(company_id) in ('owner', 'editor'));
create policy finance_read on public.imperio_v2_finance_entries for select to authenticated
using (public.imperio_v2_role(company_id) = 'owner');
create policy finance_create on public.imperio_v2_finance_entries for insert to authenticated
with check (author_id = auth.uid() and public.imperio_v2_role(company_id) = 'owner');

revoke all on public.imperio_v2_companies, public.imperio_v2_members, public.imperio_v2_projects,
  public.imperio_v2_messages, public.imperio_v2_stock_items, public.imperio_v2_stock_moves,
  public.imperio_v2_finance_entries from anon, authenticated;
grant select on public.imperio_v2_companies, public.imperio_v2_members to authenticated;
grant select, insert on public.imperio_v2_projects, public.imperio_v2_messages, public.imperio_v2_stock_items,
  public.imperio_v2_stock_moves, public.imperio_v2_finance_entries to authenticated;
grant update (name, data, revision, updated_at) on public.imperio_v2_projects to authenticated;
grant update (name, unit, minimum) on public.imperio_v2_stock_items to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('imperio-v2-project-photos', 'imperio-v2-project-photos', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif']);

create function public.imperio_v2_photo_role(path text)
returns text language sql stable set search_path = ''
as $$
  select public.imperio_v2_role(project.company_id)
  from public.imperio_v2_projects project
  where project.company_id::text = split_part(path, '/', 1)
    and project.id::text = split_part(path, '/', 2)
    and split_part(path, '/', 3) <> ''
$$;
revoke all on function public.imperio_v2_photo_role(text) from public;
grant execute on function public.imperio_v2_photo_role(text) to authenticated;

create policy imperio_v2_photo_read on storage.objects for select to authenticated
using (bucket_id = 'imperio-v2-project-photos' and public.imperio_v2_photo_role(name) is not null);
create policy imperio_v2_photo_create on storage.objects for insert to authenticated
with check (bucket_id = 'imperio-v2-project-photos' and public.imperio_v2_photo_role(name) in ('owner', 'editor'));

commit;
