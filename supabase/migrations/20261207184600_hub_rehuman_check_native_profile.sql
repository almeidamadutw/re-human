create function public.hub_rehuman_can_start(subject uuid, granted_role text, granted_units text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = subject and p.active and p.role = granted_role
      and (p.unit_id = any(granted_units) or (
        p.role = 'rh' and exists (
          select 1 from app_private.rh_unit_memberships m
          where m.profile_id = p.id and m.unit_id = any(granted_units)
        )
      ))
  );
$$;

revoke all on function public.hub_rehuman_can_start(uuid, text, text[]) from public, anon, authenticated;
grant execute on function public.hub_rehuman_can_start(uuid, text, text[]) to service_role;
