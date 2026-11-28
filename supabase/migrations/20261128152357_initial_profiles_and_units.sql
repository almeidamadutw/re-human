create schema app_private;
revoke all privileges on schema app_private from public, anon, authenticated;
grant usage on schema app_private to authenticated;

create table public.units (
  id text primary key,
  name text not null check (btrim(name) <> '')
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 160),
  role text not null check (role in ('rh', 'colaborador')),
  unit_id text not null references public.units (id),
  active boolean not null default true
);

create index profiles_unit_name_idx on public.profiles (unit_id, full_name, id);

insert into public.units (id, name)
values ('sorocaba', 'Sorocaba'), ('salto', 'Salto');

alter table public.units enable row level security;
alter table public.profiles enable row level security;

revoke all privileges on table public.units, public.profiles from public, anon, authenticated;
grant select on table public.units, public.profiles to authenticated;

-- The helper reads the caller's own profile without applying the profile policy recursively.
create function app_private.current_rh_unit()
returns text
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select profile.unit_id
  from public.profiles as profile
  where profile.id = (select auth.uid())
    and profile.role = 'rh'
    and profile.active;
$$;

revoke all privileges on function app_private.current_rh_unit() from public, anon, authenticated;
grant execute on function app_private.current_rh_unit() to authenticated;

create policy "Active members can read profiles within their scope"
on public.profiles for select to authenticated
using (
  (id = (select auth.uid()) and active)
  or unit_id = (select app_private.current_rh_unit())
);

create policy "Active members can read their own unit"
on public.units for select to authenticated
using (
  exists (
    select 1
    from public.profiles as profile
    where profile.id = (select auth.uid())
      and profile.active
      and profile.unit_id = units.id
  )
);
