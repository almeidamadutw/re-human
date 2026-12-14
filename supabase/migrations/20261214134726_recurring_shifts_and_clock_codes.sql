create table public.shift_templates (
  id uuid primary key,
  unit_id text not null references public.units(id),
  name text not null check (char_length(name) between 1 and 100 and name ~ '[^[:space:]]' and name !~ '[[:cntrl:]]'),
  days jsonb not null check (jsonb_typeof(days) = 'array' and jsonb_array_length(days) = 5),
  created_at timestamptz not null,
  created_by uuid not null,
  updated_at timestamptz not null,
  updated_by uuid not null
);

create index shift_templates_unit_name_idx on public.shift_templates (unit_id, name, id);
create index shifts_active_unit_date_id_idx on public.shifts (unit_id, shift_date, id) where cancelled_at is null;

alter table public.shift_templates enable row level security;
revoke all privileges on table public.shift_templates from public, anon, authenticated;
grant select on table public.shift_templates to authenticated;

create policy "RH can read shift templates in authorized units"
on public.shift_templates for select to authenticated
using (unit_id in (select app_private.current_rh_units()));

create function app_private.save_shift_template(
  request_unit_id text, template_id uuid, template_name text, template_days jsonb, expected_updated_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  normalized_name text := btrim(template_name);
  normalized_days jsonb;
  existing public.shift_templates%rowtype;
  action_time timestamptz := clock_timestamp();
begin
  if not exists (select 1 from app_private.current_rh_units() as allowed(id) where allowed.id = request_unit_id) then
    raise exception using errcode = '42501', message = 'Shift templates are unavailable for this unit.';
  end if;
  if template_id is null or normalized_name is null or char_length(normalized_name) not between 1 and 100
    or normalized_name !~ '[^[:space:]]' or normalized_name ~ '[[:cntrl:]]'
    or jsonb_typeof(template_days) is distinct from 'array'
  then
    raise exception using errcode = '22023', message = 'Invalid shift template.';
  end if;
  if jsonb_array_length(template_days) <> 5 or exists (
    select 1 from jsonb_array_elements(template_days) as day(value)
    where jsonb_typeof(day.value) is distinct from 'object'
      or jsonb_typeof(day.value -> 'weekday') is distinct from 'number'
      or coalesce(day.value ->> 'weekday', '') !~ '^[1-7]$'
      or coalesce(day.value ->> 'startsAt', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or coalesce(day.value ->> 'endsAt', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or day.value ->> 'startsAt' >= day.value ->> 'endsAt'
      or ((day.value ->> 'breakStartsAt') is null) <> ((day.value ->> 'breakEndsAt') is null)
      or (
        day.value ->> 'breakStartsAt' is not null and (
          day.value ->> 'breakStartsAt' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          or day.value ->> 'breakEndsAt' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
          or day.value ->> 'breakStartsAt' <= day.value ->> 'startsAt'
          or day.value ->> 'breakEndsAt' >= day.value ->> 'endsAt'
          or day.value ->> 'breakEndsAt' <= day.value ->> 'breakStartsAt'
        )
      )
  ) or (
    select count(distinct day.value ->> 'weekday') from jsonb_array_elements(template_days) as day(value)
  ) <> 5 then
    raise exception using errcode = '22023', message = 'A shift template requires five distinct valid workdays.';
  end if;

  select jsonb_agg(jsonb_build_object(
      'weekday', day.value -> 'weekday', 'startsAt', day.value ->> 'startsAt', 'endsAt', day.value ->> 'endsAt',
      'breakStartsAt', day.value ->> 'breakStartsAt', 'breakEndsAt', day.value ->> 'breakEndsAt'
    ) order by day.value ->> 'weekday') into normalized_days
  from jsonb_array_elements(template_days) as day(value);

  if expected_updated_at is null then
    insert into public.shift_templates (id, unit_id, name, days, created_at, created_by, updated_at, updated_by)
    values (template_id, request_unit_id, normalized_name, normalized_days, action_time, actor_id, action_time, actor_id)
    on conflict (id) do nothing
    returning * into existing;
    if found then
      return to_jsonb(existing);
    end if;
  end if;

  select template.* into existing
  from public.shift_templates as template
  where template.id = template_id and template.unit_id = request_unit_id
  for update;
  if not found then
    return null;
  end if;
  if existing.updated_at is distinct from expected_updated_at then
    if existing.updated_by = actor_id and existing.name = normalized_name and existing.days = normalized_days then
      return to_jsonb(existing);
    end if;
    return null;
  end if;
  if existing.name = normalized_name and existing.days = normalized_days then
    return to_jsonb(existing);
  end if;

  update public.shift_templates as template
  set name = normalized_name, days = normalized_days, updated_by = actor_id,
      updated_at = greatest(clock_timestamp(), template.updated_at + interval '1 microsecond')
  where template.id = template_id
  returning * into existing;
  return to_jsonb(existing);
end;
$$;

create function app_private.process_recurring_shifts(
  request_unit_id text, template_id uuid, expected_updated_at timestamptz,
  request_employee_ids uuid[], starts_on date, ends_on date, excluded_dates date[], commit_shifts boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  template public.shift_templates%rowtype;
  active_count integer;
  planned_count integer;
  excluded_count integer;
  created_count integer;
begin
  if not exists (select 1 from app_private.current_rh_units() as allowed(id) where allowed.id = request_unit_id) then
    raise exception using errcode = '42501', message = 'Recurring shifts are unavailable for this unit.';
  end if;
  if template_id is null or expected_updated_at is null or starts_on is null or ends_on is null
    or starts_on not between date '2000-01-01' and date '2099-12-31'
    or ends_on not between starts_on and date '2099-12-31' or ends_on - starts_on > 365
    or coalesce(cardinality(request_employee_ids), 0) not between 1 and 200
    or commit_shifts is null or excluded_dates is null or cardinality(excluded_dates) > 366
    or exists (select 1 from unnest(excluded_dates) as skipped(day) where day is null or day not between starts_on and ends_on)
  then
    raise exception using errcode = '22023', message = 'Invalid recurring shift options.';
  end if;

  select saved.* into template from public.shift_templates as saved
  where saved.id = template_id and saved.unit_id = request_unit_id
  for share;
  if not found or template.updated_at <> expected_updated_at then
    raise exception using errcode = '40001', message = 'The shift template changed.';
  end if;

  perform profile.id from public.profiles as profile
  where profile.id = any(request_employee_ids) and profile.unit_id = request_unit_id
    and profile.role = 'colaborador' and profile.active
  order by profile.id
  for share;
  get diagnostics active_count = row_count;
  if active_count <> cardinality(request_employee_ids) then
    raise exception using errcode = '22023', message = 'Select distinct active employees from this unit.';
  end if;

  with workdays as (
    select starts_on + day.offset_days as shift_date, schedule.*
    from generate_series(0, ends_on - starts_on) as day(offset_days)
    join jsonb_to_recordset(template.days) as schedule(
      weekday integer, "startsAt" time, "endsAt" time, "breakStartsAt" time, "breakEndsAt" time
    ) on schedule.weekday = extract(isodow from starts_on + day.offset_days)
  ),
  planned as (
    select employee.id as employee_id, workdays.*,
      workdays.shift_date = any(excluded_dates) as excluded
    from workdays cross join unnest(request_employee_ids) as employee(id)
  ),
  available as (
    select planned.* from planned
    where not planned.excluded and not exists (
      select 1 from public.shifts as shift
      where shift.employee_id = planned.employee_id and shift.shift_date = planned.shift_date
        and (shift.cancelled_at is null or shift.unit_id = request_unit_id)
    )
  ),
  inserted as (
    insert into public.shifts (
      unit_id, employee_id, shift_date, starts_at, ends_at, break_starts_at, break_ends_at, created_by
    )
    select request_unit_id, employee_id, shift_date, "startsAt", "endsAt", "breakStartsAt", "breakEndsAt", actor_id
    from available where commit_shifts
    order by employee_id, shift_date
    on conflict (employee_id, shift_date) where cancelled_at is null do nothing
    returning id
  )
  select count(*)::integer, count(*) filter (where excluded)::integer,
    case when commit_shifts then (select count(*)::integer from inserted) else (select count(*)::integer from available) end
  into planned_count, excluded_count, created_count
  from planned;

  return jsonb_build_object(
    'planned', planned_count, 'excluded', excluded_count,
    'preserved', planned_count - excluded_count - created_count, 'created', created_count
  );
end;
$$;

create function public.save_shift_template(
  request_unit_id text, template_id uuid, template_name text, template_days jsonb, expected_updated_at timestamptz
)
returns jsonb language sql security invoker set search_path = ''
as $$
  select app_private.save_shift_template(request_unit_id, template_id, template_name, template_days, expected_updated_at);
$$;

create function public.process_recurring_shifts(
  request_unit_id text, template_id uuid, expected_updated_at timestamptz,
  request_employee_ids uuid[], starts_on date, ends_on date, excluded_dates date[], commit_shifts boolean
)
returns jsonb language sql security invoker set search_path = ''
as $$
  select app_private.process_recurring_shifts(
    request_unit_id, template_id, expected_updated_at, request_employee_ids, starts_on, ends_on, excluded_dates, commit_shifts
  );
$$;

revoke all privileges on function
  app_private.save_shift_template(text, uuid, text, jsonb, timestamptz),
  public.save_shift_template(text, uuid, text, jsonb, timestamptz),
  app_private.process_recurring_shifts(text, uuid, timestamptz, uuid[], date, date, date[], boolean),
  public.process_recurring_shifts(text, uuid, timestamptz, uuid[], date, date, date[], boolean)
from public, anon, authenticated;
grant execute on function
  app_private.save_shift_template(text, uuid, text, jsonb, timestamptz),
  public.save_shift_template(text, uuid, text, jsonb, timestamptz),
  app_private.process_recurring_shifts(text, uuid, timestamptz, uuid[], date, date, date[], boolean),
  public.process_recurring_shifts(text, uuid, timestamptz, uuid[], date, date, date[], boolean)
to authenticated;

create table public.attendance_clock_codes (
  unit_id text not null references public.units(id),
  clock_code text not null check (clock_code ~ '^[0-9]{1,32}$'),
  employee_id uuid not null references public.profiles(id),
  updated_at timestamptz not null,
  updated_by uuid not null,
  primary key (unit_id, clock_code)
);

alter table public.attendance_clock_codes enable row level security;
revoke all privileges on table public.attendance_clock_codes from public, anon, authenticated;
grant select on table public.attendance_clock_codes to authenticated;

create policy "RH can read clock codes in authorized units"
on public.attendance_clock_codes for select to authenticated
using (unit_id in (select app_private.current_rh_units()));

create function app_private.confirm_attendance_import_with_clock_codes(
  request_unit_id text, request_punches jsonb, confirmed_clock_codes jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  mapping record;
  existing public.attendance_clock_codes%rowtype;
  new_count integer;
begin
  if not exists (select 1 from app_private.current_rh_units() as allowed(id) where allowed.id = request_unit_id) then
    raise exception using errcode = '42501', message = 'Attendance import is unavailable for this unit.';
  end if;
  if jsonb_typeof(confirmed_clock_codes) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Invalid confirmed clock codes.';
  end if;
  if jsonb_array_length(confirmed_clock_codes) > 1000 or exists (
    select 1 from jsonb_array_elements(confirmed_clock_codes) as item(mapping)
    where jsonb_typeof(item.mapping) is distinct from 'object'
      or jsonb_typeof(item.mapping -> 'clock_code') is distinct from 'string'
      or coalesce(item.mapping ->> 'clock_code', '') !~ '^[0-9]{1,32}$'
      or item.mapping ->> 'employee_id' is null or not (item.mapping ? 'expected_updated_at')
  ) or (
    select count(distinct item.mapping ->> 'clock_code') from jsonb_array_elements(confirmed_clock_codes) as item(mapping)
  ) <> jsonb_array_length(confirmed_clock_codes) then
    raise exception using errcode = '22023', message = 'Invalid confirmed clock codes.';
  end if;

  -- A unit lock also covers new codes without an existing row to lock.
  perform pg_advisory_xact_lock(hashtextextended('re-human:attendance-clock-codes:' || request_unit_id, 0));
  new_count := public.process_attendance_punch_import(request_unit_id, request_punches, true);

  if exists (
    select 1
    from jsonb_to_recordset(confirmed_clock_codes) as requested(employee_id uuid)
    left join (
      select distinct employee_id from jsonb_to_recordset(request_punches) as punch(employee_id uuid)
    ) as punches on punches.employee_id = requested.employee_id
    where punches.employee_id is null
  ) then
    raise exception using errcode = '22023', message = 'A confirmed clock code must match an imported active employee.';
  end if;

  for mapping in
    select * from jsonb_to_recordset(confirmed_clock_codes) as code(clock_code text, employee_id uuid, expected_updated_at timestamptz)
    order by clock_code
  loop
    select code.* into existing from public.attendance_clock_codes as code
    where code.unit_id = request_unit_id and code.clock_code = mapping.clock_code
    for update;
    if existing.employee_id = mapping.employee_id then
      continue;
    end if;
    if existing.updated_at is distinct from mapping.expected_updated_at then
      raise exception using errcode = '40001', message = 'A confirmed clock code changed.';
    end if;

    insert into public.attendance_clock_codes (unit_id, clock_code, employee_id, updated_at, updated_by)
    values (request_unit_id, mapping.clock_code, mapping.employee_id, clock_timestamp(), actor_id)
    on conflict (unit_id, clock_code) do update
      set employee_id = excluded.employee_id, updated_by = excluded.updated_by,
        updated_at = greatest(clock_timestamp(), attendance_clock_codes.updated_at + interval '1 microsecond');
  end loop;

  return new_count;
end;
$$;

create function public.confirm_attendance_import_with_clock_codes(
  request_unit_id text, request_punches jsonb, confirmed_clock_codes jsonb
)
returns integer language sql security invoker set search_path = ''
as $$
  select app_private.confirm_attendance_import_with_clock_codes(request_unit_id, request_punches, confirmed_clock_codes);
$$;

revoke all privileges on function
  app_private.confirm_attendance_import_with_clock_codes(text, jsonb, jsonb),
  public.confirm_attendance_import_with_clock_codes(text, jsonb, jsonb)
from public, anon, authenticated;
grant execute on function
  app_private.confirm_attendance_import_with_clock_codes(text, jsonb, jsonb),
  public.confirm_attendance_import_with_clock_codes(text, jsonb, jsonb)
to authenticated;
