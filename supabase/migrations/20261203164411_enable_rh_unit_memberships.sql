create table app_private.rh_unit_memberships (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  unit_id text not null references public.units (id) on delete cascade,
  primary key (profile_id, unit_id)
);

alter table app_private.rh_unit_memberships enable row level security;
revoke all privileges on table app_private.rh_unit_memberships from public, anon, authenticated;

-- The profile's primary unit remains authorized without a supplemental membership.
create function app_private.current_rh_units()
returns setof text
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  with own_profile as (
    select profile.id, profile.unit_id
    from public.profiles as profile
    where profile.id = (select auth.uid())
      and profile.role = 'rh'
      and profile.active
      and coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true'
  )
  select profile.unit_id from own_profile as profile
  union
  select membership.unit_id
  from app_private.rh_unit_memberships as membership
  join own_profile as profile on profile.id = membership.profile_id;
$$;

revoke all privileges on function app_private.current_rh_units() from public, anon, authenticated;
grant execute on function app_private.current_rh_units() to authenticated;

alter policy "Active members can read profiles within their scope"
on public.profiles
using (
  coalesce((select auth.jwt() ->> 'is_anonymous'), 'false') <> 'true'
  and (
    (id = (select auth.uid()) and active)
    or unit_id in (select app_private.current_rh_units())
  )
);

alter policy "Active members can read their own unit"
on public.units
using (
  id in (select app_private.current_rh_units())
  or exists (
    select 1 from public.profiles as profile
    where profile.id = (select auth.uid())
      and profile.active
      and profile.unit_id = units.id
  )
);

alter policy "RH can read shifts from their own unit"
on public.shifts
using (unit_id in (select app_private.current_rh_units()));

alter policy "RH can assign shifts to active employees in their unit"
on public.shifts
with check (
  unit_id in (select app_private.current_rh_units())
  and created_by = (select auth.uid())
  and exists (
    select 1 from public.profiles as profile
    where profile.id = shifts.employee_id
      and profile.unit_id = shifts.unit_id
      and profile.role = 'colaborador'
      and profile.active
  )
);

alter policy "RH can edit current shifts for active employees in their unit"
on public.shifts
using (
  cancelled_at is null
  and unit_id in (select app_private.current_rh_units())
  and exists (
    select 1 from public.profiles as profile
    where profile.id = shifts.employee_id
      and profile.unit_id = shifts.unit_id
      and profile.role = 'colaborador'
      and profile.active
  )
)
with check (unit_id in (select app_private.current_rh_units()));

alter policy "RH can read punches from their own unit"
on public.attendance_punches
using (unit_id in (select app_private.current_rh_units()));

alter policy "RH can add punches for active employees in their own unit"
on public.attendance_punches
with check (
  unit_id in (select app_private.current_rh_units())
  and imported_by = (select auth.uid())
  and exists (
    select 1 from public.profiles as profile
    where profile.id = attendance_punches.employee_id
      and profile.unit_id = attendance_punches.unit_id
      and profile.role = 'colaborador'
      and profile.active
  )
);

create or replace function public.process_attendance_punch_import(
  request_unit_id text,
  request_punches jsonb,
  commit_import boolean
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_count integer;
begin
  if not exists (
    select 1 from app_private.current_rh_units() as authorized(unit_id)
    where authorized.unit_id = request_unit_id
  ) then
    raise exception using errcode = '42501', message = 'Attendance import is unavailable for this unit.';
  end if;

  if jsonb_typeof(request_punches) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Invalid attendance import payload.';
  end if;

  if jsonb_array_length(request_punches) not between 1 and 10000 or commit_import is null then
    raise exception using errcode = '22023', message = 'Invalid attendance import payload.';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(request_punches) as punch(employee_id uuid, punch_date date, punch_time time(0))
    left join public.profiles as profile
      on profile.id = punch.employee_id
      and profile.unit_id = request_unit_id
      and profile.role = 'colaborador'
      and profile.active
    where profile.id is null
      or punch.punch_date is null
      or punch.punch_date not between date '2000-01-01' and date '2099-12-31'
      or punch.punch_time is null
      or punch.punch_time >= time '24:00'
  ) then
    raise exception using errcode = '22023', message = 'Invalid punch or employee outside the active unit.';
  end if;

  if commit_import then
    insert into public.attendance_punches (unit_id, employee_id, punch_date, punch_time)
    select request_unit_id, punch.employee_id, punch.punch_date, punch.punch_time
    from jsonb_to_recordset(request_punches) as punch(employee_id uuid, punch_date date, punch_time time(0))
    -- Overlapping imports acquire conflicting keys in the same order.
    order by punch.punch_date, punch.punch_time, punch.employee_id
    on conflict (unit_id, punch_date, punch_time, employee_id) do nothing;

    get diagnostics new_count = row_count;
  else
    select count(*)::integer into new_count
    from (
      select distinct employee_id, punch_date, punch_time
      from jsonb_to_recordset(request_punches) as punch(employee_id uuid, punch_date date, punch_time time(0))
    ) as incoming
    where not exists (
      select 1 from public.attendance_punches as existing
      where existing.unit_id = request_unit_id
        and existing.employee_id = incoming.employee_id
        and existing.punch_date = incoming.punch_date
        and existing.punch_time = incoming.punch_time
    );
  end if;

  return new_count;
end;
$$;
