create table app_private.hub_login_settings (
  singleton boolean primary key default true check (singleton),
  exclusive boolean not null default false
);
insert into app_private.hub_login_settings default values;

create table app_private.hub_native_sessions (
  id uuid primary key references auth.sessions (id) on delete cascade,
  subject uuid not null references public.profiles (id) on delete cascade,
  hub_key text not null check (hub_key ~ '^[a-f0-9]{64}$'),
  role text not null check (role in ('rh', 'colaborador')),
  units text[] not null check (cardinality(units) >= 1),
  lease_until timestamptz not null
);

revoke all on app_private.hub_login_settings, app_private.hub_native_sessions from public, anon, authenticated;
alter table app_private.hub_login_settings enable row level security;
alter table app_private.hub_native_sessions enable row level security;

create function public.hub_rehuman_requires_sso()
returns boolean language sql stable security definer set search_path = '' as $$
  select exclusive from app_private.hub_login_settings where singleton;
$$;
revoke all on function public.hub_rehuman_requires_sso() from public;
grant execute on function public.hub_rehuman_requires_sso() to anon, authenticated;

create function public.hub_rehuman_create_profile(subject uuid, hub_user uuid, full_name text, granted_role text, granted_units text[])
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if granted_role not in ('rh', 'colaborador') or granted_role is null
    or coalesce(cardinality(granted_units), 0) not between 1 and 2 or array_position(granted_units, null) is not null
    or not (granted_units <@ array['salto', 'sorocaba'])
    or (granted_role = 'colaborador' and cardinality(granted_units) <> 1)
    or not exists (select 1 from auth.users u where u.id = subject and u.raw_app_meta_data->>'ceoClubHubUserId' = hub_user::text)
  then return false; end if;

  insert into public.profiles (id, full_name, role, unit_id, active)
    values (subject, full_name, granted_role, granted_units[1], true)
    on conflict (id) do nothing;
  if not found then return true; end if;

  if granted_role = 'rh' then
    insert into app_private.rh_unit_memberships (profile_id, unit_id)
      select subject, unit from unnest(granted_units) as unit where unit <> granted_units[1]
      on conflict do nothing;
  end if;
  return true;
end;
$$;

create function public.hub_rehuman_bind_session(
  session_key uuid, hub_key text, subject uuid, granted_role text, granted_units text[], hub_expires_at timestamptz, create_binding boolean
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  profile public.profiles%rowtype;
  allowed text[];
  lease timestamptz := least(hub_expires_at, now() + interval '2 minutes');
begin
  select p.* into profile from public.profiles p where p.id = subject and p.active and p.role = granted_role;
  if not found or hub_expires_at is null or hub_expires_at <= now()
    or not exists (select 1 from auth.sessions s where s.id = session_key and s.user_id = subject)
  then return false; end if;

  select array_agg(unit_id order by unit_id) into allowed from (
    select profile.unit_id
    union
    select m.unit_id from app_private.rh_unit_memberships m where granted_role = 'rh' and m.profile_id = subject
  ) native where unit_id = any(granted_units);
  if coalesce(cardinality(allowed), 0) = 0 then return false; end if;

  if create_binding then
    insert into app_private.hub_native_sessions (id, subject, hub_key, role, units, lease_until)
      values (session_key, subject, hub_key, granted_role, allowed, lease)
      on conflict (id) do nothing;
  else
    update app_private.hub_native_sessions s set units = allowed, lease_until = lease
      where s.id = session_key and s.hub_key = hub_rehuman_bind_session.hub_key
        and s.subject = hub_rehuman_bind_session.subject and s.role = granted_role
        and s.lease_until > '-infinity'::timestamptz;
  end if;
  return found;
end;
$$;

create function public.hub_rehuman_revoke_session(session_key uuid)
returns void language sql security definer set search_path = '' as $$
  update app_private.hub_native_sessions set lease_until = '-infinity'::timestamptz where id = session_key;
$$;

revoke all on function public.hub_rehuman_create_profile(uuid, uuid, text, text, text[]),
  public.hub_rehuman_bind_session(uuid, text, uuid, text, text[], timestamptz, boolean),
  public.hub_rehuman_revoke_session(uuid) from public, anon, authenticated;
grant execute on function public.hub_rehuman_create_profile(uuid, uuid, text, text, text[]),
  public.hub_rehuman_bind_session(uuid, text, uuid, text, text[], timestamptz, boolean),
  public.hub_rehuman_revoke_session(uuid) to service_role;

create function app_private.hub_allows_unit(request_unit text default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.subject = (select auth.uid()) and s.lease_until > now()
      and (request_unit is null or request_unit = any(s.units))
      and exists (select 1 from public.profiles p where p.id = s.subject and p.active and p.role = s.role)
    from app_private.hub_native_sessions s
    where s.id = (select case
      when auth.jwt()->>'session_id' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then (auth.jwt()->>'session_id')::uuid
    end)
  ), not (select public.hub_rehuman_requires_sso()));
$$;
revoke all on function app_private.hub_allows_unit(text) from public, anon, authenticated;
grant execute on function app_private.hub_allows_unit(text) to authenticated;

create or replace function app_private.current_rh_units()
returns setof text language sql stable security definer set search_path = '' set row_security = off as $$
  with own_profile as (
    select profile.id, profile.unit_id
    from public.profiles as profile
    where profile.id = (select auth.uid()) and profile.role = 'rh' and profile.active
      and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true'
  ), native as (
    select profile.unit_id from own_profile as profile
    union
    select membership.unit_id from app_private.rh_unit_memberships as membership
    join own_profile as profile on profile.id = membership.profile_id
  )
  select native.unit_id from native where app_private.hub_allows_unit(native.unit_id);
$$;

create policy "Hub session scope" on public.profiles as restrictive for select to authenticated
using (case when id = (select auth.uid()) then (select app_private.hub_allows_unit()) else app_private.hub_allows_unit(unit_id) end);

create policy "Hub session scope" on public.units as restrictive for select to authenticated
using (app_private.hub_allows_unit(id));

create policy "Hub session scope" on public.shifts as restrictive for all to authenticated
using (app_private.hub_allows_unit(unit_id)) with check (app_private.hub_allows_unit(unit_id));

create policy "Hub session scope" on public.attendance_punches as restrictive for all to authenticated
using (app_private.hub_allows_unit(unit_id)) with check (app_private.hub_allows_unit(unit_id));
