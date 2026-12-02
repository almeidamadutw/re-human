create table public.attendance_punches (
  unit_id text not null references public.units (id),
  employee_id uuid not null references public.profiles (id),
  punch_date date not null,
  punch_time time(0) without time zone not null,
  imported_at timestamp with time zone not null default now(),
  imported_by uuid default auth.uid() references auth.users (id) on delete set null,
  primary key (unit_id, punch_date, punch_time, employee_id),
  constraint attendance_punch_date_is_supported check (
    punch_date between date '2000-01-01' and date '2099-12-31'
  ),
  constraint attendance_punch_time_is_on_same_day check (punch_time < time '24:00')
);

create index attendance_punches_employee_date_idx
  on public.attendance_punches (employee_id, unit_id, punch_date, punch_time);

alter table public.attendance_punches enable row level security;

revoke all privileges on table public.attendance_punches from public, anon, authenticated;
grant select (unit_id, employee_id, punch_date, punch_time)
  on table public.attendance_punches to authenticated;
grant insert (unit_id, employee_id, punch_date, punch_time)
  on table public.attendance_punches to authenticated;

create policy "RH can read punches from their own unit"
on public.attendance_punches for select to authenticated
using (unit_id = (select app_private.current_rh_unit()));

create policy "Active employees can read their own punches from their current unit"
on public.attendance_punches for select to authenticated
using (
  employee_id = (select auth.uid())
  and exists (
    select 1 from public.profiles as profile
    where profile.id = attendance_punches.employee_id
      and profile.unit_id = attendance_punches.unit_id
      and profile.role = 'colaborador'
      and profile.active
  )
);

create policy "RH can add punches for active employees in their own unit"
on public.attendance_punches for insert to authenticated
with check (
  unit_id = (select app_private.current_rh_unit())
  and imported_by = (select auth.uid())
  and exists (
    select 1 from public.profiles as profile
    where profile.id = attendance_punches.employee_id
      and profile.unit_id = attendance_punches.unit_id
      and profile.role = 'colaborador'
      and profile.active
  )
);

create function public.process_attendance_punch_import(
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
  if request_unit_id is null or request_unit_id is distinct from (select app_private.current_rh_unit()) then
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

revoke all privileges on function public.process_attendance_punch_import(text, jsonb, boolean)
  from public, anon, authenticated;
grant execute on function public.process_attendance_punch_import(text, jsonb, boolean)
  to authenticated;
