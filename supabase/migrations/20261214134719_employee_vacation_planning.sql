create table public.employee_vacation_balances (
  employee_id uuid primary key references public.employee_records(id),
  reference_date date not null check (reference_date between date '2000-01-01' and date '2099-12-31'),
  opening_days integer not null check (opening_days between 0 and 366),
  period_end date check (period_end between reference_date and date '2099-12-31'),
  note text check (char_length(note) <= 240),
  updated_at timestamptz not null,
  updated_by uuid not null,
  updated_by_name text not null
);

alter table public.employee_vacation_balances enable row level security;
revoke all privileges on table public.employee_vacation_balances from public, anon, authenticated;
grant select on table public.employee_vacation_balances to authenticated;

-- Only the RH of the unit and the worker linked to the record can see the opening balance.
create policy "Read vacation balances within employee record scope"
on public.employee_vacation_balances for select to authenticated
using (
  exists (select 1 from public.employee_records as entry where entry.id = employee_vacation_balances.employee_id)
);

create function app_private.save_employee_vacation_balance(
  record_id uuid,
  request_unit_id text,
  balance_reference_date date,
  balance_opening_days integer,
  balance_period_end date,
  balance_note text,
  expected_updated_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  actor_name text;
  normalized_note text := nullif(btrim(balance_note, E' \t\n\r\f\013'), '');
  existing public.employee_vacation_balances%rowtype;
  same_payload boolean;
begin
  select profile.full_name into actor_name from public.profiles as profile
  where profile.id = actor_id and request_unit_id in (select app_private.current_rh_units());
  if not found then return false; end if;

  if record_id is null or balance_reference_date is null or balance_opening_days is null
    or balance_reference_date not between date '2000-01-01' and date '2099-12-31'
    or balance_opening_days not between 0 and 366
    or balance_period_end not between balance_reference_date and date '2099-12-31'
    or char_length(normalized_note) > 240
  then
    raise exception using errcode = '22023', message = 'Invalid vacation balance.';
  end if;

  -- Serialize all attempts for the same employee, including the first balance.
  perform 1 from public.employee_records as entry
  where entry.id = record_id and entry.unit_id = request_unit_id and entry.active
  for update;
  if not found then return false; end if;

  select balance.* into existing from public.employee_vacation_balances as balance
  where balance.employee_id = record_id for update;
  if not found then
    if expected_updated_at is not null then return false; end if;
    insert into public.employee_vacation_balances (
      employee_id, reference_date, opening_days, period_end, note, updated_at, updated_by, updated_by_name
    ) values (
      record_id, balance_reference_date, balance_opening_days, balance_period_end, normalized_note,
      clock_timestamp(), actor_id, actor_name
    );
    return true;
  end if;

  same_payload := row(existing.reference_date, existing.opening_days, existing.period_end, existing.note)
    is not distinct from row(balance_reference_date, balance_opening_days, balance_period_end, normalized_note);
  if existing.updated_at is distinct from expected_updated_at then
    return same_payload and existing.updated_by = actor_id;
  end if;
  if same_payload then return true; end if;

  update public.employee_vacation_balances as balance
  set reference_date = balance_reference_date, opening_days = balance_opening_days,
      period_end = balance_period_end, note = normalized_note,
      updated_at = greatest(clock_timestamp(), existing.updated_at + interval '1 microsecond'),
      updated_by = actor_id, updated_by_name = actor_name
  where balance.employee_id = record_id;
  return found;
end;
$$;

create function public.save_employee_vacation_balance(
  record_id uuid,
  request_unit_id text,
  balance_reference_date date,
  balance_opening_days integer,
  balance_period_end date default null,
  balance_note text default null,
  expected_updated_at timestamptz default null
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select app_private.save_employee_vacation_balance(
    record_id, request_unit_id, balance_reference_date, balance_opening_days,
    balance_period_end, balance_note, expected_updated_at
  );
$$;

revoke all privileges on function
  app_private.save_employee_vacation_balance(uuid, text, date, integer, date, text, timestamptz),
  public.save_employee_vacation_balance(uuid, text, date, integer, date, text, timestamptz)
from public, anon, authenticated;
grant execute on function
  app_private.save_employee_vacation_balance(uuid, text, date, integer, date, text, timestamptz),
  public.save_employee_vacation_balance(uuid, text, date, integer, date, text, timestamptz)
to authenticated;

-- Keep the inputs in one snapshot and expose only approved spans, mapped to the
-- same profile IDs used by the clock records and schedules.
create or replace function public.get_hour_bank_inputs(
  request_unit_id text,
  source_before date,
  request_employee_id uuid default null
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'shifts', coalesce((
      select jsonb_agg(scheduled)
      from (
        select employee_id, shift_date, starts_at, ends_at, break_starts_at, break_ends_at
        from public.shifts
        where unit_id = request_unit_id
          and shift_date < source_before
          and cancelled_at is null
          and (request_employee_id is null or employee_id = request_employee_id)
      ) as scheduled
    ), '[]'::jsonb),
    'punches', coalesce((
      select jsonb_agg(markings)
      from (
        select employee_id, punch_date, punch_time
        from public.attendance_punches
        where unit_id = request_unit_id
          and punch_date < source_before
          and (request_employee_id is null or employee_id = request_employee_id)
      ) as markings
    ), '[]'::jsonb),
    'requests', coalesce((
      select jsonb_agg(approved)
      from (
        select id, employee_id, request_type, request_date, decided_at, requested_minutes, adjustment_operation,
          original_punch_time, effective_punch_time, adjustment_recorded_at
        from public.employee_requests
        where unit_id = request_unit_id
          and request_date < source_before
          and status = 'aprovada'
          and (request_employee_id is null or employee_id = request_employee_id)
      ) as approved
    ), '[]'::jsonb),
    'vacations', coalesce((
      select jsonb_agg(approved_vacation)
      from (
        select entry.profile_id as employee_id, vacation.start_date, vacation.end_date
        from public.employee_vacations as vacation
        join public.employee_records as entry on entry.id = vacation.employee_id
        where entry.unit_id = request_unit_id
          and entry.profile_id is not null
          and vacation.status = 'aprovada'
          and vacation.start_date < source_before
          and (request_employee_id is null or entry.profile_id = request_employee_id)
      ) as approved_vacation
    ), '[]'::jsonb)
  );
$$;

revoke all privileges on function public.get_hour_bank_inputs(text, date, uuid) from public, anon, authenticated;
grant execute on function public.get_hour_bank_inputs(text, date, uuid) to authenticated;
