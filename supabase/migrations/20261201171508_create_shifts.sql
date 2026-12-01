create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.profiles (id),
  unit_id text not null references public.units (id),
  shift_date date not null,
  starts_at time without time zone not null,
  ends_at time without time zone not null,
  break_starts_at time without time zone,
  break_ends_at time without time zone,
  cancelled_at timestamp with time zone,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamp with time zone not null default now(),
  constraint shifts_calendar_date check (shift_date between date '0001-01-01' and date '9999-12-31'),
  constraint shifts_same_day_time_order check (starts_at < ends_at and ends_at < time '24:00'),
  constraint shifts_break_within_working_hours check (
    (break_starts_at is null and break_ends_at is null)
    or (
      break_starts_at is not null and break_ends_at is not null
      and starts_at < break_starts_at
      and break_starts_at < break_ends_at
      and break_ends_at < ends_at
    )
  )
);

create unique index shifts_active_employee_date_idx
  on public.shifts (employee_id, shift_date)
  where cancelled_at is null;

create index shifts_unit_date_idx on public.shifts (unit_id, shift_date, starts_at);

create function app_private.set_shift_audit_timestamps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  if old.cancelled_at is null and new.cancelled_at is not null then
    new.cancelled_at := new.updated_at;
  end if;
  return new;
end;
$$;

revoke all privileges on function app_private.set_shift_audit_timestamps() from public, anon, authenticated;

create trigger set_shift_audit_timestamps
  before update on public.shifts
  for each row execute function app_private.set_shift_audit_timestamps();

alter table public.shifts enable row level security;

revoke all privileges on table public.shifts from public, anon, authenticated;
grant select on table public.shifts to authenticated;
grant insert (employee_id, unit_id, shift_date, starts_at, ends_at, break_starts_at, break_ends_at)
  on table public.shifts to authenticated;
grant update (starts_at, ends_at, break_starts_at, break_ends_at, cancelled_at)
  on table public.shifts to authenticated;

create policy "RH can read shifts from their own unit"
on public.shifts for select to authenticated
using (unit_id = (select app_private.current_rh_unit()));

create policy "Active employees can read their own current shifts"
on public.shifts for select to authenticated
using (
  employee_id = (select auth.uid()) and cancelled_at is null
  and exists (
    select 1 from public.profiles as profile
    where profile.id = shifts.employee_id
      and profile.unit_id = shifts.unit_id
      and profile.role = 'colaborador'
      and profile.active
  )
);

create policy "RH can assign shifts to active employees in their unit"
on public.shifts for insert to authenticated
with check (
  unit_id = (select app_private.current_rh_unit())
  and created_by = (select auth.uid())
  and exists (
    select 1 from public.profiles as profile
    where profile.id = shifts.employee_id
      and profile.unit_id = shifts.unit_id
      and profile.role = 'colaborador'
      and profile.active
  )
);

create policy "RH can edit current shifts for active employees in their unit"
on public.shifts for update to authenticated
using (
  cancelled_at is null
  and unit_id = (select app_private.current_rh_unit())
  and exists (
    select 1 from public.profiles as profile
    where profile.id = shifts.employee_id
      and profile.unit_id = shifts.unit_id
      and profile.role = 'colaborador'
      and profile.active
  )
)
with check (unit_id = (select app_private.current_rh_unit()));
