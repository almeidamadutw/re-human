-- Only the Hub broker may provision a new, explicitly reserved native identity.
create table private.hub_provisioned_profiles (
  subject uuid primary key references auth.users(id) on delete cascade,
  hub_id uuid not null unique
);
alter table private.hub_provisioned_profiles enable row level security;
revoke all on private.hub_provisioned_profiles from public, anon, authenticated;

create function public.hub_prepare_native_profile(
  p_subject uuid, p_hub uuid, p_name text, p_role text, p_units text[], p_central_only boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare
  native_email text;
  registered uuid;
  prior public.profiles%rowtype;
begin
  if p_hub is null or p_subject is null or p_name is null or length(trim(p_name)) not between 1 and 160 then
    raise exception 'Invalid profile';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_subject::text,0));
  select u.email into native_email from auth.users u where u.id=p_subject
    and u.raw_app_meta_data->>'hub_user_id'=p_hub::text
    and u.raw_app_meta_data->>'hub_broker'='ceoclubhub'
    and u.email=('hub.' || p_subject::text || '@identity.invalid');
  if not found then raise exception 'Reserved identity required'; end if;
  select hub_id into registered from private.hub_provisioned_profiles where subject=p_subject;
  if registered is not null and registered <> p_hub then raise exception 'Identity mismatch'; end if;
  select * into prior from public.profiles where id=p_subject for update;

  if p_central_only is distinct from false or p_role not in ('rh','colaborador') or p_role is null
    or coalesce(cardinality(p_units),0)=0 or (p_role='colaborador' and cardinality(p_units)<>1)
    or exists(select 1 from unnest(p_units) u where u is null or not exists(select 1 from public.units x where x.id=u))
  then raise exception 'Invalid role or unit'; end if;
  if prior.id is null then
    if registered is not null then raise exception 'Native profile was removed'; end if;
    insert into public.profiles(id,full_name,role,unit_id,active)
      values(p_subject,p_name,p_role,p_units[1],true);
    if p_role='rh' then
      insert into app_private.rh_unit_memberships(profile_id,unit_id)
        select p_subject, u from unnest(p_units) u where u<>p_units[1] on conflict do nothing;
    end if;
  elsif registered is null or prior.role<>p_role or not prior.active then
    raise exception 'An existing profile requires an explicit link';
  end if;

  insert into private.hub_provisioned_profiles(subject,hub_id) values(p_subject,p_hub)
    on conflict (subject) do nothing;
end; $$;
revoke all on function public.hub_prepare_native_profile(uuid,uuid,text,text,text[],boolean) from public, anon, authenticated;
grant execute on function public.hub_prepare_native_profile(uuid,uuid,text,text,text[],boolean) to service_role;

-- Resolve an existing active employee only within a selected, verified RH unit.
create function public.hub_profile_directory(p_search text, p_unit text)
returns table(subject uuid, name text, role text, units text[])
language sql stable security definer set search_path = '' as $$
  select p.id, p.full_name, p.role, scope.units
  from public.profiles p cross join lateral (
    select array_agg(distinct allowed.unit_id order by allowed.unit_id) as units
    from (
      select p.unit_id
      union all select m.unit_id from app_private.rh_unit_memberships m
      where p.role='rh' and m.profile_id=p.id
    ) allowed
  ) scope
  where p.active and p.role in ('rh','colaborador') and p_unit=any(scope.units)
    and char_length(trim(p_search)) between 2 and 80
    and strpos(lower(p.full_name), lower(trim(p_search)))>0
  order by lower(p.full_name), p.id limit 35;
$$;
revoke all on function public.hub_profile_directory(text,text) from public, anon, authenticated;
grant execute on function public.hub_profile_directory(text,text) to service_role;
